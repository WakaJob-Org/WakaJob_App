import React, { useState } from 'react';
import {
    StyleSheet,
    View,
    Text,
    TouchableOpacity,
    FlatList,
    Dimensions,
    StatusBar,
    RefreshControl,
    Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeInRight } from 'react-native-reanimated';

const { width } = Dimensions.get('window');

import notificationService, { NotificationData } from '../../services/notificationService';
import { useNotifications } from '../../context/NotificationContext';
import { loadJobForDetails } from '../../utils/jobMapping';

type Notification = NotificationData;

import { useNavigation } from '@react-navigation/native';

const NotificationsScreen: React.FC = () => {
    const navigation = useNavigation();
    const insets = useSafeAreaInsets();
    const { unreadCount, setUnreadCount } = useNotifications();
    const [activeTab, setActiveTab] = useState('All');
    const [notifications, setNotifications] = useState<Notification[]>([]);
    const [refreshing, setRefreshing] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [openingJobId, setOpeningJobId] = useState<string | null>(null);

    const fetchNotifications = async () => {
        try {
            setError(null);
            const data = await notificationService.getNotifications();
            setNotifications(data);
            setUnreadCount(data.filter((n) => n.isUnread).length);
        } catch (err: any) {
            const msg = err?.response?.data?.message || err?.message || 'Could not load notifications';
            console.error('Error loading notifications:', msg);
            setError(msg);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    React.useEffect(() => {
        fetchNotifications();
    }, []);

    const getIcon = (type: string) => {
        switch (type) {
            case 'application_received': return { name: 'send-outline', color: '#1972ca', bg: '#EBF4FF' };
            case 'application_accepted': return { name: 'checkmark-circle-outline', color: '#10B981', bg: '#DCFCE7' };
            case 'job_match': return { name: 'notifications-outline', color: '#1972ca', bg: '#EBF4FF' };
            case 'profile_viewed': return { name: 'briefcase-outline', color: '#6B7280', bg: '#F3F4F6' };
            case 'message': return { name: 'mail-outline', color: '#6B7280', bg: '#F3F4F6' };
            default: return { name: 'notifications-outline', color: '#1972ca', bg: '#EBF4FF' };
        }
    };

    const handleMarkAllRead = async () => {
        // Optimistic update
        setNotifications(notifications.map(n => ({ ...n, isUnread: false })));
        setUnreadCount(0);
        try {
            await notificationService.markAllAsRead();
        } catch (error) {
            console.error(error);
        }
    };

    const handleNotificationPress = async (item: Notification) => {
        const id = item.id;

        // Optimistic update
        const wasUnread = notifications.find(n => n.id === id)?.isUnread;
        setNotifications(notifications.map(n =>
            n.id === id ? { ...n, isUnread: false } : n
        ));
        if (wasUnread) setUnreadCount(unreadCount - 1);

        // Open the job this notification is about (if it has one) straight away;
        // marking it read happens in the background.
        if (item.jobId) {
            openJob(item.jobId);
        }

        try {
            await notificationService.markAsRead(id);
        } catch (error) {
            console.error(error);
        }
    };

    const handleDelete = async (item: Notification) => {
        const previous = notifications;
        const previousUnread = unreadCount;

        // Optimistic: remove it now, put it back if the delete fails.
        setNotifications(notifications.filter(n => n.id !== item.id));
        if (item.isUnread) setUnreadCount(unreadCount - 1);

        try {
            await notificationService.deleteNotification(item.id);
        } catch (err: any) {
            setNotifications(previous);
            setUnreadCount(previousUnread);
            Alert.alert('Could not delete', typeof err === 'string' ? err : 'Please try again.');
        }
    };

    const handleClearAll = () => {
        if (notifications.length === 0) return;

        Alert.alert(
            'Clear all notifications',
            'Delete all of your notifications? This cannot be undone.',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete all',
                    style: 'destructive',
                    onPress: async () => {
                        const previous = notifications;
                        const previousUnread = unreadCount;
                        setNotifications([]);
                        setUnreadCount(0);
                        try {
                            await notificationService.deleteAllNotifications(previous.map(n => n.id));
                        } catch (err: any) {
                            setNotifications(previous);
                            setUnreadCount(previousUnread);
                            Alert.alert('Could not clear', typeof err === 'string' ? err : 'Please try again.');
                        }
                    },
                },
            ]
        );
    };

    const openJob = async (jobId: string) => {
        if (openingJobId) return;
        setOpeningJobId(jobId);
        try {
            const job = await loadJobForDetails(jobId);
            if (!job) {
                Alert.alert('Job unavailable', 'This job is no longer available.');
                return;
            }
            (navigation as any).navigate('JobDetails', { job });
        } finally {
            setOpeningJobId(null);
        }
    };

    // What the current tab shows: everything, only unread, or only read.
    const visibleNotifications = notifications.filter((n) =>
        activeTab === 'Unread' ? n.isUnread : activeTab === 'Read' ? !n.isUnread : true
    );

    const onRefresh = () => {
        setRefreshing(true);
        fetchNotifications();
    };

    const renderItem = ({ item, index }: { item: Notification, index: number }) => {
        const iconConfig = getIcon(item.type);

        return (
            <TouchableOpacity 
                onPress={() => handleNotificationPress(item)}
                activeOpacity={0.7}
            >
                <Animated.View
                    entering={FadeInRight.delay(index * 100).duration(500)}
                    style={[
                        styles.notificationItem,
                        item.isUnread && styles.unreadItem
                    ]}
                >
                    {item.isUnread && <View style={styles.unreadIndicatorBar} />}

                    <View style={[styles.iconContainer, { backgroundColor: iconConfig.bg }]}>
                        <Ionicons name={iconConfig.name as any} size={24} color={iconConfig.color} />
                    </View>

                    <View style={styles.contentContainer}>
                        <View style={styles.itemHeader}>
                            <Text style={styles.title}>{item.title}</Text>
                            <Text style={styles.time}>{item.time}</Text>
                        </View>
                        <Text style={styles.description}>{item.description}</Text>

                        {item.isUnread ? (
                            <View style={styles.unreadLabelContainer}>
                                <View style={styles.unreadDot} />
                                <Text style={styles.unreadText}>UNREAD</Text>
                            </View>
                        ) : (
                            <View style={styles.unreadLabelContainer}>
                                <Ionicons name="checkmark-done" size={13} color="#9CA3AF" />
                                <Text style={styles.readText}>READ</Text>
                            </View>
                        )}
                    </View>

                    <TouchableOpacity
                        style={styles.deleteBtn}
                        onPress={() => handleDelete(item)}
                        activeOpacity={0.6}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        accessibilityLabel="Delete notification"
                    >
                        <Ionicons name="trash-outline" size={20} color="#9CA3AF" />
                    </TouchableOpacity>
                </Animated.View>
            </TouchableOpacity>
        );
    };

    return (
        <View style={[styles.container, { paddingTop: insets.top }]}>

            <View style={styles.header}>
                <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                    <Ionicons name="arrow-back" size={24} color="#333" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Notifications</Text>
                <TouchableOpacity onPress={handleMarkAllRead}>
                    <Text style={styles.markReadText}>Mark all as read</Text>
                </TouchableOpacity>
            </View>

            <View style={styles.tabsContainer}>
                {['All', 'Unread', 'Read'].map((tab) => (
                    <TouchableOpacity
                        key={tab}
                        style={[styles.tab, activeTab === tab && styles.activeTab]}
                        onPress={() => setActiveTab(tab)}
                    >
                        <Text style={[styles.tabText, activeTab === tab && styles.activeTabText]}>{tab}</Text>
                    </TouchableOpacity>
                ))}

                <View style={{ flex: 1 }} />
                {notifications.length > 0 && (
                    <TouchableOpacity onPress={handleClearAll} style={styles.clearAllBtn} activeOpacity={0.7}>
                        <Ionicons name="trash-outline" size={14} color="#EF4444" />
                        <Text style={styles.clearAllText}>Clear all</Text>
                    </TouchableOpacity>
                )}
            </View>

            <FlatList
                data={visibleNotifications}
                renderItem={renderItem}
                keyExtractor={(item) => item.id}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.listContent}
                refreshControl={
                    <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#1972ca']} />
                }
                ListEmptyComponent={
                    loading ? <View /> : (
                        <View style={{ alignItems: 'center', paddingTop: 60, paddingHorizontal: 30 }}>
                            <Ionicons name={error ? 'cloud-offline-outline' : 'notifications-off-outline'} size={48} color="#9BA4B1" />
                            <Text style={{ marginTop: 12, fontSize: 16, fontWeight: '700', color: '#111827' }}>
                                {error
                                    ? 'Could not load notifications'
                                    : notifications.length > 0 && activeTab === 'Unread'
                                        ? 'No unread notifications'
                                        : notifications.length > 0 && activeTab === 'Read'
                                            ? 'No read notifications'
                                            : 'No notifications yet'}
                            </Text>
                            <Text style={{ marginTop: 6, fontSize: 13, color: '#6B7280', textAlign: 'center' }}>
                                {error || (notifications.length > 0
                                    ? 'Switch tabs to see your other notifications.'
                                    : 'When something happens on your account, it will show up here.')}
                            </Text>
                        </View>
                    )
                }
            />
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#FFFFFF',
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingVertical: 15,
        justifyContent: 'space-between',
    },
    backBtn: {
        padding: 5,
    },
    headerTitle: {
        fontSize: 22,
        fontWeight: '800',
        color: '#111827',
    },
    deleteBtn: {
        paddingLeft: 10,
        alignSelf: 'center',
    },
    clearAllBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingVertical: 6,
    },
    clearAllText: {
        fontSize: 13,
        fontWeight: '600',
        color: '#EF4444',
    },
    markReadText: {
        fontSize: 14,
        color: '#1972ca',
        fontWeight: '600',
    },
    tabsContainer: {
        flexDirection: 'row',
        paddingHorizontal: 20,
        gap: 12,
        marginBottom: 10,
    },
    tab: {
        paddingHorizontal: 20,
        paddingVertical: 8,
        borderRadius: 20,
        backgroundColor: '#F3F4F6',
    },
    activeTab: {
        backgroundColor: '#1972ca',
    },
    tabText: {
        fontSize: 14,
        fontWeight: '600',
        color: '#6B7280',
    },
    activeTabText: {
        color: '#FFFFFF',
    },
    listContent: {
        paddingBottom: 40,
    },
    notificationItem: {
        flexDirection: 'row',
        padding: 20,
        borderBottomWidth: 1,
        borderBottomColor: '#F3F4F6',
        backgroundColor: '#FFFFFF',
    },
    unreadItem: {
        backgroundColor: '#F8FAFF',
    },
    unreadIndicatorBar: {
        position: 'absolute',
        top: 0,
        left: 0,
        bottom: 0,
        width: 4,
        backgroundColor: '#1972ca',
    },
    iconContainer: {
        width: 48,
        height: 48,
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 15,
    },
    contentContainer: {
        flex: 1,
    },
    itemHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 4,
    },
    title: {
        fontSize: 16,
        fontWeight: '700',
        color: '#111827',
        flex: 1,
    },
    time: {
        fontSize: 12,
        color: '#9BA4B1',
        marginLeft: 10,
    },
    description: {
        fontSize: 14,
        color: '#4B5563',
        lineHeight: 20,
        marginBottom: 8,
    },
    unreadLabelContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    unreadDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: '#1972ca',
    },
    unreadText: {
        fontSize: 11,
        fontWeight: '800',
        color: '#1972ca',
        letterSpacing: 0.5,
    },
    readText: {
        fontSize: 11,
        fontWeight: '700',
        color: '#9CA3AF',
        letterSpacing: 0.5,
    },
    loadMoreBtn: {
        paddingVertical: 30,
        alignItems: 'center',
    },
    loadMoreText: {
        fontSize: 13,
        fontWeight: '800',
        color: '#9BA4B1',
        letterSpacing: 1,
    },
});

export default NotificationsScreen;
