import React, { useState, useEffect } from 'react';
import {
    StyleSheet,
    View,
    Text,
    TextInput,
    TouchableOpacity,
    ScrollView,
    FlatList,
    ActivityIndicator,
    Alert,
    RefreshControl,
    Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import jobService, { Job } from '../../services/jobService';
import {
    currentUserId,
    loadEmployerJobs,
    saveEmployerJobs,
} from '../../services/employerJobsCache';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Text as UiText } from '@/components/ui/text';
import Header from '../../components/Header';

// Turns a created_at timestamp into "2 days ago" / "1 month ago" style text
const getRelativeTime = (dateString?: string): string => {
    if (!dateString) return '';
    const posted = new Date(dateString).getTime();
    if (isNaN(posted)) return '';

    const diffSec = Math.floor((Date.now() - posted) / 1000);
    if (diffSec < 60) return 'Just now';

    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} minute${diffMin !== 1 ? 's' : ''} ago`;

    const diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return `${diffHour} hour${diffHour !== 1 ? 's' : ''} ago`;

    const diffDay = Math.floor(diffHour / 24);
    if (diffDay < 7) return `${diffDay} day${diffDay !== 1 ? 's' : ''} ago`;

    const diffWeek = Math.floor(diffDay / 7);
    if (diffWeek < 5) return `${diffWeek} week${diffWeek !== 1 ? 's' : ''} ago`;

    const diffMonth = Math.floor(diffDay / 30);
    if (diffMonth < 12) return `${diffMonth} month${diffMonth !== 1 ? 's' : ''} ago`;

    const diffYear = Math.floor(diffDay / 365);
    return `${diffYear} year${diffYear !== 1 ? 's' : ''} ago`;
};

const EmployerDashboardScreen: React.FC = () => {
    const navigation = useNavigation<any>();
    const [loading, setLoading] = useState(true);
    const [jobs, setJobs] = useState<Job[]>([]);
    const [applicantsByJob, setApplicantsByJob] = useState<Record<string, any[]>>({});
    const [refreshing, setRefreshing] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');

    const filteredJobs = jobs.filter(job => {
        const query = searchQuery.trim().toLowerCase();
        if (!query) return true;
        return (
            job.position_vacant?.toLowerCase().includes(query) ||
            job.location?.toLowerCase().includes(query)
        );
    });

    // Open from the saved copy when there is one (no loading, no network). Only
    // download when nothing is saved yet - the first time, or after a job was
    // posted/edited - or when the user pulls to refresh.
    useFocusEffect(
        React.useCallback(() => {
            loadSavedOrFetch();
            return () => {};
        }, [])
    );

    const loadSavedOrFetch = async () => {
        const userId = await currentUserId();
        if (!userId) {
            setLoading(false);
            return;
        }

        const saved = await loadEmployerJobs(userId);
        if (saved) {
            setJobs(saved.jobs);
            setApplicantsByJob(saved.applicantsByJob);
            setLoading(false);
            return;
        }

        await fetchEmployerData();
    };

    const handlePostJob = () => {
        navigation.navigate('CreateJob');
    };

    const fetchEmployerData = async (isRefreshing = false) => {
        try {
            if (!isRefreshing) setLoading(true);
            // The user id comes from the stored login token - no network call.
            const userId = await currentUserId();
            if (!userId) return;

            // In a real app, we'd fetch jobs posted by THIS employer
            // For now, we filter existing jobs or show an empty state
            const allJobs = await jobService.getJobs();
            const myJobs = allJobs.filter(j => j.employer_id === userId);
            setJobs(myJobs);

            // Fetch each job's applicants in parallel so the "New Applicants" row can render
            const applicantsEntries = await Promise.all(
                myJobs.map(async (job) => {
                    const applicants = await jobService.getJobApplicants(job.id);
                    return [job.id, applicants] as const;
                })
            );
            const byJob = Object.fromEntries(applicantsEntries);
            setApplicantsByJob(byJob);

            // Keep this copy so the next time the screen opens it needs no loading.
            await saveEmployerJobs(userId, { jobs: myJobs, applicantsByJob: byJob });
        } catch (error) {
            console.error('Error fetching employer data:', error);
        } finally {
            if (!isRefreshing) setLoading(false);
        }
    };

    const onRefresh = React.useCallback(async () => {
        setRefreshing(true);
        await fetchEmployerData(true);
        setRefreshing(false);
    }, []);

    const confirmDeleteJob = (job: Job) => {
        Alert.alert(
            'Delete Job',
            `Are you sure you want to delete "${job.position_vacant}"? This cannot be undone.`,
            [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: () => deleteJob(job.id) }
            ]
        );
    };

    const deleteJob = async (jobId: string) => {
        try {
            setLoading(true);
            await jobService.deleteJob(jobId);
            const remaining = jobs.filter(j => j.id !== jobId);
            setJobs(remaining);

            // keep the saved copy in step with the deletion
            const userId = await currentUserId();
            if (userId) {
                const { [jobId]: _removed, ...restApplicants } = applicantsByJob;
                await saveEmployerJobs(userId, { jobs: remaining, applicantsByJob: restApplicants });
            }
            Alert.alert('Success', 'Job deleted successfully.');
        } catch (error: any) {
            Alert.alert('Error', error || 'Failed to delete job.');
        } finally {
            setLoading(false);
        }
    };

    const openApplicants = (job: Job) => {
        navigation.navigate('JobApplicants', {
            jobId: job.id,
            jobTitle: (job as any).title || job.position_vacant || 'Job',
        });
    };

    const formatJobType = (type?: string) =>
        String(type || '')
            .split('-')
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join('-');

    const renderJobItem = ({ item }: { item: Job }) => {
        const title = (item as any).title || item.position_vacant || item.category || 'Professional Trade';
        const applicants = applicantsByJob[item.id] || [];
        const isOpen = item.is_active !== false;
        const MAX_AVATARS = 5;

        return (
            <TouchableOpacity
                style={styles.jobCard}
                activeOpacity={0.9}
                onPress={() => openApplicants(item)}
            >
                {/* Title + counters */}
                <View style={styles.cardTopRow}>
                    <Text style={styles.jobTitle} numberOfLines={2}>{title}</Text>
                    <View style={styles.pillsRow}>
                        <Badge className="border-transparent bg-[#F1EFE9] px-2.5 py-1">
                            <UiText className="text-xs font-semibold text-gray-600">
                                {applicants.length} applicant{applicants.length !== 1 ? 's' : ''}
                            </UiText>
                        </Badge>
                        <Badge className={isOpen ? 'border-transparent px-3 py-1' : 'border-transparent bg-gray-200 px-3 py-1'}>
                            <UiText className={isOpen ? 'text-xs font-bold' : 'text-xs font-bold text-gray-500'}>
                                {isOpen ? 'open' : 'closed'}
                            </UiText>
                        </Badge>
                    </View>
                </View>

                {/* Key facts */}
                <View style={styles.statsRow}>
                    <View style={styles.statCol}>
                        <Text style={styles.statLabel}>type</Text>
                        <Text style={styles.statValue} numberOfLines={1}>{formatJobType(item.job_type) || '-'}</Text>
                    </View>
                    <View style={styles.statCol}>
                        <Text style={styles.statLabel}>salary</Text>
                        <Text style={styles.statValue} numberOfLines={1}>{item.salary || '-'}</Text>
                    </View>
                    <View style={styles.statCol}>
                        <Text style={styles.statLabel}>category</Text>
                        <Text style={styles.statValue} numberOfLines={1}>{item.category || '-'}</Text>
                    </View>
                </View>

                <View style={styles.cardDivider} />

                {/* Applicants + actions */}
                <View style={styles.bottomRow}>
                    <View style={styles.applicantsBlock}>
                        <Text style={styles.statLabel}>applicants</Text>
                        {applicants.length === 0 ? (
                            <Text style={styles.noApplicantsText}>No applicants yet</Text>
                        ) : (
                            <View style={styles.avatarStack}>
                                {applicants.slice(0, MAX_AVATARS).map((app, idx) => {
                                    // The applicant's account info is nested under `users`
                                    // on the application record (see jobService.getJobApplicants).
                                    const photo = app.users?.profiles?.profile_image_url;
                                    const name = app.users?.full_name || 'A';
                                    return (
                                        <Avatar
                                            key={app.id || app._id || idx}
                                            alt={name}
                                            className={`size-9 border-2 border-white ${idx > 0 ? '-ml-2.5' : ''}`}
                                        >
                                            {photo ? <AvatarImage source={{ uri: photo }} /> : null}
                                            <AvatarFallback className="bg-primary">
                                                <UiText className="text-[13px] font-bold text-white">
                                                    {name.charAt(0).toUpperCase()}
                                                </UiText>
                                            </AvatarFallback>
                                        </Avatar>
                                    );
                                })}
                                {applicants.length > MAX_AVATARS && (
                                    <View style={[styles.avatarStackItem, styles.avatarOverlap, styles.avatarStackMore]}>
                                        <Text style={[styles.avatarStackInitial, styles.avatarStackMoreText]}>
                                            +{applicants.length - MAX_AVATARS}
                                        </Text>
                                    </View>
                                )}
                            </View>
                        )}
                    </View>

                    <View style={styles.actionsRow}>
                        <TouchableOpacity
                            onPress={() => confirmDeleteJob(item)}
                            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                            accessibilityLabel="Delete job"
                        >
                            <Ionicons name="trash-outline" size={20} color="#EF4444" />
                        </TouchableOpacity>
                        <TouchableOpacity
                            onPress={() => navigation.navigate('CreateJob', { jobToEdit: item })}
                            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                            accessibilityLabel="Edit job"
                        >
                            <Ionicons name="create-outline" size={20} color="#334155" />
                        </TouchableOpacity>
                        <TouchableOpacity
                            onPress={() => openApplicants(item)}
                            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                            accessibilityLabel="View applicants"
                        >
                            <Ionicons name="arrow-forward" size={20} color="#334155" />
                        </TouchableOpacity>
                    </View>
                </View>
            </TouchableOpacity>
        );
    };

    return (
        <View style={styles.container}>
            <Header
                title="My Listings"
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showSettings={false}
                showNotification={false}
                rightElement={
                    <View style={styles.headerSearchWrapper}>
                        <Ionicons name="search-outline" size={16} color="#FFFFFF" />
                        <TextInput
                            style={styles.headerSearchInput}
                            placeholder="Search listings"
                            placeholderTextColor="rgba(255,255,255,0.75)"
                            value={searchQuery}
                            onChangeText={setSearchQuery}
                        />
                    </View>
                }
            />

            {loading ? (
                <View style={styles.center}>
                    <ActivityIndicator size="large" color="#1972ca" />
                </View>
            ) : (
                <View style={{ flex: 1 }}>
                    <FlatList
                        data={filteredJobs}
                        keyExtractor={(item) => item.id}
                        renderItem={renderJobItem}
                        contentContainerStyle={styles.listContent}
                        ListHeaderComponent={
                            filteredJobs.length > 0 ? (
                                <Text style={styles.sectionTitle}>Recent Postings</Text>
                            ) : undefined
                        }
                        refreshControl={
                            <RefreshControl
                                refreshing={refreshing}
                                onRefresh={onRefresh}
                                colors={['#1972ca']}
                                tintColor={'#1972ca'}
                            />
                        }
                        ListEmptyComponent={
                            <View style={styles.emptyState}>
                                <View style={styles.emptyIconContainer}>
                                    <Ionicons name="briefcase-outline" size={60} color="#E5E7EB" />
                                </View>
                                <Text style={styles.emptyTitle}>
                                    {searchQuery ? 'No Matching Listings' : 'No Jobs Posted Yet'}
                                </Text>
                                <Text style={styles.emptySubtitle}>
                                    {searchQuery ? 'Try a different search term' : 'Start hiring by posting your first job listing'}
                                </Text>
                                {!searchQuery && (
                                    <TouchableOpacity
                                        style={styles.postButton}
                                        onPress={handlePostJob}
                                    >
                                        <Text style={styles.postButtonText}>Post a Job</Text>
                                    </TouchableOpacity>
                                )}
                            </View>
                        }
                    />
                </View>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#F9FAFB',
    },
    headerSearchWrapper: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255,255,255,0.18)',
        borderRadius: 10,
        paddingHorizontal: 10,
        height: 36,
        width: 160,
        gap: 6,
    },
    headerSearchInput: {
        flex: 1,
        fontSize: 13,
        color: '#FFFFFF',
        padding: 0,
    },
    listContent: {
        padding: 20,
    },
    sectionTitle: {
        fontSize: 16,
        fontWeight: '700',
        color: '#111827',
        marginBottom: 14,
    },
    // My Listings card: title + counters on top, key facts, then the people who
    // applied with edit / delete / open-applicants actions along the bottom.
    jobCard: {
        backgroundColor: '#FFFFFF',
        borderRadius: 20,
        padding: 18,
        marginBottom: 14,
        borderWidth: 1,
        borderColor: '#EEF1F5',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.07,
        shadowRadius: 8,
        elevation: 3,
    },
    cardTopRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: 10,
    },
    jobTitle: {
        flex: 1,
        fontSize: 22,
        fontWeight: '800',
        color: '#111827',
    },
    pillsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 2,
    },
    countPill: {
        backgroundColor: '#F1EFE9',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 14,
    },
    countPillText: {
        fontSize: 12,
        fontWeight: '600',
        color: '#4B5563',
    },
    statusPill: {
        backgroundColor: '#1972ca',
        paddingHorizontal: 11,
        paddingVertical: 5,
        borderRadius: 14,
    },
    statusPillClosed: {
        backgroundColor: '#E5E7EB',
    },
    statusPillText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    statusPillTextClosed: {
        color: '#6B7280',
    },
    statsRow: {
        flexDirection: 'row',
        marginTop: 16,
        gap: 12,
    },
    statCol: {
        flex: 1,
    },
    statLabel: {
        fontSize: 11,
        color: '#9CA3AF',
        marginBottom: 3,
    },
    statValue: {
        fontSize: 15,
        fontWeight: '700',
        color: '#111827',
    },
    cardDivider: {
        height: 1,
        backgroundColor: '#EEF1F5',
        marginTop: 16,
        marginBottom: 12,
    },
    bottomRow: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        gap: 12,
    },
    applicantsBlock: {
        flex: 1,
    },
    noApplicantsText: {
        fontSize: 13,
        color: '#9CA3AF',
        marginTop: 2,
    },
    actionsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 18,
        paddingBottom: 6,
    },
    avatarStack: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    avatarStackItem: {
        width: 36,
        height: 36,
        borderRadius: 18,
        borderWidth: 2,
        borderColor: '#FFFFFF',
        backgroundColor: '#1972ca',
        justifyContent: 'center',
        alignItems: 'center',
        overflow: 'hidden',
    },
    avatarOverlap: {
        marginLeft: -10,
    },
    avatarStackImage: {
        width: '100%',
        height: '100%',
    },
    avatarStackInitial: {
        fontSize: 13,
        color: '#FFFFFF',
        fontWeight: '700',
    },
    avatarStackMore: {
        backgroundColor: '#E5E7EB',
    },
    avatarStackMoreText: {
        color: '#6B7280',
    },
    center: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    emptyState: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        paddingTop: 100,
        paddingHorizontal: 40,
    },
    emptyIconContainer: {
        marginBottom: 20,
    },
    emptyTitle: {
        fontSize: 18,
        fontWeight: '700',
        color: '#111827',
        marginBottom: 8,
    },
    emptySubtitle: {
        fontSize: 14,
        color: '#6B7280',
        textAlign: 'center',
        marginBottom: 30,
        lineHeight: 20,
    },
    postButton: {
        backgroundColor: '#1972ca',
        paddingHorizontal: 24,
        paddingVertical: 12,
        borderRadius: 10,
    },
    postButtonText: {
        color: '#FFFFFF',
        fontSize: 15,
        fontWeight: '700',
    },
});

export default EmployerDashboardScreen;
