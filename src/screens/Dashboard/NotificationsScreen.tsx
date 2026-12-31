import React, { useState } from 'react';
import {
    StyleSheet,
    View,
    Text,
    TouchableOpacity,
    FlatList,
    Modal,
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
    const [selectedNotification, setSelectedNotification] = useState<Notification | null>(null);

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

        // Open detail sheet (user can jump to job/application or message company)
        setSelectedNotification(item);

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

    // Filter between All and Unread, then group into RECENT vs EARLIER
    const visibleNotifications = notifications.filter((n) =>
        activeTab === 'Unread' ? n.isUnread : true
    );

    const isRecentNotification = (n: Notification) => {
        const t = String(n.time || '').toLowerCase();
        return t.includes('just now') || t.includes('min') || t.includes('hour') || t.includes('h ago') || t.includes('today');
    };

    const recentList = visibleNotifications.filter(isRecentNotification);
    const earlierList = visibleNotifications.filter((n) => !isRecentNotification(n));
    const groupedData: Array<{ kind: 'header'; title: string; id: string } | { kind: 'item'; data: Notification; id: string }> = [
        ...(recentList.length > 0 ? [{ kind: 'header' as const, title: 'RECENT', id: 'hdr-recent' }, ...recentList.map((d) => ({ kind: 'item' as const, data: d, id: d.id }))] : []),
        ...(earlierList.length > 0 ? [{ kind: 'header' as const, title: 'EARLIER', id: 'hdr-earlier' }, ...earlierList.map((d) => ({ kind: 'item' as const, data: d, id: d.id }))] : []),
    ];

    const onRefresh = () => {
        setRefreshing(true);
        fetchNotifications();
    };

    const renderGroupedRow = ({ item, index }: { item: { kind: 'header'; title: string; id: string } | { kind: 'item'; data: Notification; id: string }; index: number }) => {
        if (item.kind === 'header') {
            return (
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#64748B', letterSpacing: 1, marginTop: 14, marginBottom: 8 }}>
                    {item.title}
                </Text>
            );
        }
        return renderItem({ item: item.data, index });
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
                {['All', 'Unread'].map((tab) => (
                    <TouchableOpacity
                        key={tab}
                        style={[styles.tab, activeTab === tab && styles.activeTab]}
                        onPress={() => setActiveTab(tab)}
                    >
                        <Text style={[styles.tabText, activeTab === tab && styles.activeTabText]}>
                            {tab === 'Unread' && unreadCount > 0 ? `Unread (${unreadCount})` : tab}
                        </Text>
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
                data={groupedData}
                renderItem={renderGroupedRow}
                keyExtractor={(item) => item.id}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.listContent}
                refreshControl={
                    <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#1972ca']} />
                }
                ListEmptyComponent={
                    loading ? <View /> : (
                        <View style={{ alignItems: 'center', paddingTop: 60, paddingHorizontal: 30 }}>
                            <Ionicons name={error ? 'cloud-offline-outline' : 'checkmark-done-circle-outline'} size={52} color="#1972ca" />
                            <Text style={{ marginTop: 12, fontSize: 17, fontWeight: '700', color: '#111827' }}>
                                {error ? 'Could not load notifications' : "You're all caught up"}
                            </Text>
                            <Text style={{ marginTop: 6, fontSize: 13, color: '#6B7280', textAlign: 'center', marginBottom: 18 }}>
                                {error || 'No new notifications right now. Pull down or tap Refresh to check again.'}
                            </Text>
                            <TouchableOpacity
                                style={{ backgroundColor: '#1972ca', paddingHorizontal: 22, paddingVertical: 10, borderRadius: 999 }}
                                onPress={onRefresh}
                            >
                                <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>Refresh</Text>
                            </TouchableOpacity>
                        </View>
                    )
                }
            />

            {/* Notification Detail Sheet */}
            <Modal
                visible={!!selectedNotification}
                transparent
                animationType="slide"
                onRequestClose={() => setSelectedNotification(null)}
            >
                <View style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'flex-end' }}>
                    <View style={{ backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 22 }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                            <Text style={{ fontSize: 18, fontWeight: '800', color: '#0F172A', flex: 1 }}>
                                {selectedNotification?.title}
                            </Text>
                            <TouchableOpacity onPress={() => setSelectedNotification(null)}>
                                <Ionicons name="close" size={24} color="#334155" />
                            </TouchableOpacity>
                        </View>
                        <Text style={{ fontSize: 12, color: '#64748B', marginBottom: 10 }}>{selectedNotification?.time}</Text>
                        <Text style={{ fontSize: 15, color: '#334155', lineHeight: 22, marginBottom: 20 }}>
                            {selectedNotification?.description}
                        </Text>

                        <View style={{ gap: 10 }}>
                            <TouchableOpacity
                                style={{ backgroundColor: '#1972ca', paddingVertical: 14, borderRadius: 12, alignItems: 'center' }}
                                onPress={() => {
                                    const n = selectedNotification;
                                    setSelectedNotification(null);
                                    if (n?.jobId) {
                                        openJob(n.jobId);
                                    } else {
                                        (navigation as any).navigate('MainTabs', { screen: 'Applications' });
                                    }
                                }}
                            >
                                <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 15 }}>View application</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={{ backgroundColor: '#EFF6FF', paddingVertical: 14, borderRadius: 12, alignItems: 'center' }}
                                onPress={() => {
                                    setSelectedNotification(null);
                                    (navigation as any).navigate('MainTabs', { screen: 'Chat' });
                                }}
                            >
                                <Text style={{ color: '#1972ca', fontWeight: '700', fontSize: 15 }}>Message Company</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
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
