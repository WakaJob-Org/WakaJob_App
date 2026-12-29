import React, { useState } from 'react';
import {
    StyleSheet,
    View,
    Text,
    TouchableOpacity,
    FlatList,
    RefreshControl,
    ScrollView,
    TextInput,
    Image,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import jobService from '../../services/jobService';
import ApplicationsSkeleton from '../../components/ApplicationsSkeleton';
import NotificationBellIcon from '../../components/NotificationBellIcon';
import { Badge } from '@/components/ui/badge';
import { Text as UiText } from '@/components/ui/text';
import type { Applicant } from './ApplicantProfileScreen';

import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';

type StatusKey = 'NEW' | 'UNDER REVIEW' | 'INTERVIEWING' | 'ACCEPTED' | 'REJECTED';

const FILTER_TABS = ['All', 'Sent', 'Pending', 'Interview', 'Accepted', 'Rejected'];



const STATUS_CONFIG: Record<StatusKey, { label: string; color: string; bg: string }> = {
    'NEW': { label: 'Sent', color: '#1972ca', bg: '#E3EEFA' },
    'UNDER REVIEW': { label: 'Pending', color: '#D97706', bg: '#FEF3E2' },
    'INTERVIEWING': { label: 'Interview', color: '#7C3AED', bg: '#EFE8FD' },
    'ACCEPTED': { label: 'Accepted', color: '#16A34A', bg: '#E3F6EA' },
    'REJECTED': { label: 'Rejected', color: '#EF4444', bg: '#FDE9E9' },
};

const AVATAR_COLORS: Record<string, string> = {
    SA: '#9CA3AF',
    CO: '#6B7280',
    KM: '#4B5563',
    EM: '#93C5FD',
};

interface ApplicationsScreenProps {
    onViewApplicant?: (id: string) => void;
}

// Maps a raw backend job record (position_vacant/job_type, nested users.*) into
// the shape JobDetailsScreen (and the application card) actually reads -
// same mapping DashboardScreen uses for the normal browse feed.
const mapRawJobToJob = (rawJob: any, jobId?: string | null) => ({
    id: rawJob?.id || jobId,
    title: rawJob?.title || rawJob?.position_vacant || undefined,
    company: rawJob?.users?.full_name || undefined,
    location: rawJob?.location || undefined,
    salary: rawJob?.salary || 'Competitive',
    type: rawJob?.job_type || 'Full-time',
    description: rawJob?.description,
    category: rawJob?.category,
    email: rawJob?.users?.email || '',
    phone: rawJob?.users?.profiles?.phone_number || '',
    postedAt: rawJob?.created_at,
    imageUrl: rawJob?.image_url || rawJob?.job_image,
    requirements: rawJob?.qualifications ? rawJob.qualifications.split(',') : [],
    employerId: rawJob?.employer_id,
});

const ApplicationsScreen: React.FC<ApplicationsScreenProps> = ({ onViewApplicant }) => {
    const navigation = useNavigation<any>();
    const { isAuthenticated } = useAuth();
    const [activeTab, setActiveTab] = useState('All');
    const [searchQuery, setSearchQuery] = useState('');
    const [applicants, setApplicants] = useState<Applicant[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);

    const fetchApplications = async (isRefreshing = false) => {
        try {
            if (!isRefreshing) setLoading(true);
            const fetched = await jobService.getUserApplications();

            if (fetched && fetched.length > 0) {
                // The application record itself usually only carries a job_id, not
                // the full job - resolve the actual job for each application so the
                // card shows real title/company/image instead of "Unknown Position".
                const resolvedJobs = await Promise.all(
                    fetched.map(async (item: any) => {
                        const jobId = item.job_id || item.jobId || item.job?.id || null;
                        if (item.job && (item.job.title || item.job.position_vacant)) {
                            return item.job;
                        }
                        if (!jobId) return null;
                        try {
                            return await jobService.getJobById(jobId);
                        } catch (error) {
                            console.error('Failed to resolve job for application:', error);
                            return null;
                        }
                    })
                );

                // Map backend fields → Applicant interface. Each item is a job
                // the current user applied to.
                const mapped: Applicant[] = fetched.map((item: any, index: number) => {
                    const jobId = item.job_id || item.jobId || item.job?.id || null;
                    const job = mapRawJobToJob(resolvedJobs[index], jobId);

                    const jobTitle = job.title || item.job_title || item.position || item.role || 'Unknown Position';
                    const company = job.company || item.company || item.company_name || '';

                    const initials = jobTitle
                        .trim()
                        .split(' ')
                        .filter(Boolean)
                        .map((w: string) => w[0])
                        .slice(0, 2)
                        .join('')
                        .toUpperCase();

                    // Normalise status to one of our StatusKey values
                    const rawStatus = (item.status || 'NEW').toUpperCase().trim();
                    const statusMap: Record<string, StatusKey> = {
                        'NEW': 'NEW',
                        'PENDING': 'NEW',
                        'SUBMITTED': 'NEW',
                        'UNDER REVIEW': 'UNDER REVIEW',
                        'REVIEWING': 'UNDER REVIEW',
                        'REVIEW': 'UNDER REVIEW',
                        'INTERVIEWING': 'INTERVIEWING',
                        'INTERVIEW': 'INTERVIEWING',
                        'ACCEPTED': 'ACCEPTED',
                        'HIRED': 'ACCEPTED',
                        'APPROVED': 'ACCEPTED',
                        'REJECTED': 'REJECTED',
                        'DECLINED': 'REJECTED',
                    };
                    const status: StatusKey = statusMap[rawStatus] ?? 'NEW';

                    return {
                        id: item.id || item._id || String(Math.random()),
                        name: jobTitle,
                        role: company || jobTitle,
                        location: job.location || item.location || item.user?.location || '',
                        status,
                        photo: job.imageUrl || item.profile_image_url || item.photo || item.avatar || item.user?.profile_image_url || null,
                        initials,
                        isVerified: item.is_verified || item.user?.is_verified || false,
                        bio: item.bio || item.intro_text || item.user?.bio || '',
                        skills: item.skills || item.user?.skills || [],
                        // Keep raw data for detail view
                        jobTitle,
                        company,
                        appliedAt: item.created_at || item.applied_at || '',
                        applicationId: item.id || item._id,
                        jobId,
                        job,
                    } as any;
                });
                setApplicants(mapped);
            } else {
                setApplicants([]);
            }
        } catch (error) {
            console.error('Error fetching applications:', error);
            setApplicants([]);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    // Refetch every time this tab regains focus (not just on mount) so a
    // status change made by an employer while the applicant was elsewhere
    // in the app (New -> Under Review/Accepted/Rejected) shows up without
    // requiring a manual pull-to-refresh.
    useFocusEffect(
        React.useCallback(() => {
            if (!isAuthenticated) {
                setLoading(false);
                return;
            }
            fetchApplications();
        }, [isAuthenticated])
    );

    const onRefresh = React.useCallback(() => {
        setRefreshing(true);
        fetchApplications(true);
    }, []);

    const insets = useSafeAreaInsets();

    if (loading) return <ApplicationsSkeleton />;

    const filteredApplicants = applicants.filter((item) => {
        const matchesSearch =
            searchQuery === '' ||
            item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            item.role.toLowerCase().includes(searchQuery.toLowerCase());
        const matchesTab =
            activeTab === 'All' ||
            (activeTab === 'Sent' && item.status === 'NEW') ||
            (activeTab === 'Pending' && item.status === 'UNDER REVIEW') ||
            (activeTab === 'Interview' && item.status === 'INTERVIEWING') ||
            (activeTab === 'Accepted' && item.status === 'ACCEPTED') ||
            (activeTab === 'Rejected' && item.status === 'REJECTED');
        return matchesSearch && matchesTab;
    });

    const handleViewDetails = async (item: Applicant) => {
        if (onViewApplicant) {
            onViewApplicant(item.id);
            return;
        }

        const anyItem = item as any;
        const jobId = anyItem.jobId;

        // The list fetch already resolved and mapped the real job for this
        // application (see fetchApplications) - reuse it instead of re-fetching.
        // Only fall back to a fresh fetch if that resolution didn't happen/failed.
        let job = anyItem.job?.title ? anyItem.job : null;
        if (!job && jobId) {
            try {
                const rawJob = await jobService.getJobById(jobId);
                job = mapRawJobToJob(rawJob, jobId);
            } catch (error) {
                console.error('Failed to load job details:', error);
            }
        }

        if (!job) {
            job = { id: jobId, title: anyItem.jobTitle, company: anyItem.company };
        }

        navigation.navigate('JobDetails', { job, alreadyApplied: true });
    };

    const formatJobType = (type?: string) =>
        String(type || '')
            .split('-')
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join('-');

    const renderApplicantCard = ({ item }: { item: Applicant }) => {
        const statusCfg = STATUS_CONFIG[item.status as StatusKey] ?? STATUS_CONFIG['NEW'];
        const anyItem = item as any;
        const typeLabel = formatJobType(anyItem.job?.type);
        const categoryLabel = anyItem.job?.category as string | undefined;

        return (
            <TouchableOpacity
                style={styles.appCard}
                activeOpacity={0.9}
                onPress={() => handleViewDetails(item)}
            >
                {/* Logo, job title + company, status */}
                <View style={styles.appTopRow}>
                    {item.photo ? (
                        <Image source={{ uri: item.photo }} style={styles.appLogo} />
                    ) : (
                        <View style={[styles.appLogo, styles.appLogoFallback]}>
                            <Text style={styles.appLogoInitial}>
                                {(item.name || '?').trim().charAt(0).toUpperCase()}
                            </Text>
                        </View>
                    )}

                    <View style={styles.appTitleBlock}>
                        <Text style={styles.appTitle} numberOfLines={1}>{item.name}</Text>
                        {anyItem.company ? (
                            <Text style={styles.appCompany} numberOfLines={1}>{anyItem.company}</Text>
                        ) : null}
                    </View>

                    <Badge
                        className="rounded-lg border-transparent px-3.5 py-1.5"
                        style={{ backgroundColor: statusCfg.bg }}
                    >
                        <UiText className="text-xs font-semibold" style={{ color: statusCfg.color }}>
                            {statusCfg.label}
                        </UiText>
                    </Badge>
                </View>

                {/* Location */}
                <View style={styles.appLocationRow}>
                    <Ionicons name="location-sharp" size={18} color="#1972ca" />
                    <Text style={styles.appLocationText} numberOfLines={1}>
                        {item.location || 'Location not specified'}
                    </Text>
                </View>

                {/* Job type + category */}
                {(!!typeLabel || !!categoryLabel) && (
                    <View style={styles.appChipsRow}>
                        {!!typeLabel && (
                            <View style={styles.appChip}>
                                <Text style={styles.appChipText}>{typeLabel}</Text>
                            </View>
                        )}
                        {!!categoryLabel && (
                            <View style={styles.appChip}>
                                <Text style={styles.appChipText} numberOfLines={1}>{categoryLabel}</Text>
                            </View>
                        )}
                    </View>
                )}
            </TouchableOpacity>
        );
    };

    if (!isAuthenticated) {
        return (
            <View style={styles.unauthenticatedContainer}>
                <View style={styles.unauthenticatedContent}>
                    <View style={styles.unauthenticatedIconWrap}>
                        <Ionicons name="briefcase-outline" size={64} color="#1972ca" />
                    </View>
                    <Text style={styles.unauthenticatedTitle}>My Applications</Text>
                    <Text style={styles.unauthenticatedDesc}>
                        Sign in to apply for jobs, track your application progress, and communicate with employers.
                    </Text>
                    <TouchableOpacity
                        style={styles.authButtonPrimary}
                        onPress={() => navigation.navigate('Signup')}
                    >
                        <Text style={styles.authButtonTextPrimary}>Create Account</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={styles.authButtonSecondary}
                        onPress={() => navigation.navigate('Login')}
                    >
                        <Text style={styles.authButtonTextSecondary}>Log In</Text>
                    </TouchableOpacity>
                </View>
            </View>
        );
    }

    return (
        <View style={styles.container}>
            {/* ── Header ── */}
            <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%' }}>
                    <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerIconBtn} activeOpacity={0.7}>
                        <Ionicons name="chevron-back" size={24} color="#1972ca" />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>My Applications</Text>
                    <TouchableOpacity style={styles.headerIconBtn} activeOpacity={0.7} onPress={() => navigation.navigate('Notifications')}>
                        <NotificationBellIcon color="#1F2937" />
                    </TouchableOpacity>
                </View>
            </View>

            {/* ── Search Bar ── */}
            <View style={styles.searchWrapper}>
                <Ionicons name="search-outline" size={18} color="#9CA3AF" style={styles.searchIcon} />
                <TextInput
                    style={styles.searchInput}
                    placeholder="Search your applications"
                    placeholderTextColor="#B0B8C5"
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                />
            </View>

            {/* ── Filter Tabs ── */}
            <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.tabsScroll}
                style={styles.tabsContainer}
            >
                {FILTER_TABS.map((tab) => (
                    <TouchableOpacity
                        key={tab}
                        style={[styles.tabChip, activeTab === tab && styles.activeTabChip]}
                        onPress={() => setActiveTab(tab)}
                        activeOpacity={0.8}
                    >
                        <Text
                            style={[styles.tabChipText, activeTab === tab && styles.activeTabChipText]}
                            numberOfLines={1}
                        >
                            {tab}
                        </Text>
                    </TouchableOpacity>
                ))}
            </ScrollView>

            {/* ── Content List ── */}
            <FlatList
                data={filteredApplicants}
                renderItem={renderApplicantCard}
                keyExtractor={(item) => item.id}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.listContent}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={onRefresh}
                        colors={['#1972ca']}
                        tintColor="#1972ca"
                    />
                }
                ListHeaderComponent={
                    <Text style={styles.sectionTitle}>Recent Applications</Text>
                }
                ListEmptyComponent={
                    <View style={styles.emptyState}>
                        <Ionicons name="document-text-outline" size={60} color="#D1D5DB" />
                        <Text style={styles.emptyStateText}>No applications found</Text>
                    </View>
                }
            />
        </View>
    );
};

const styles = StyleSheet.create({
    // ── Applied-job card ──
    appCard: {
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        padding: 16,
        marginBottom: 14,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.08,
        shadowRadius: 6,
        elevation: 3,
    },
    appTopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    appLogo: {
        width: 50,
        height: 50,
        borderRadius: 12,
    },
    appLogoFallback: {
        backgroundColor: '#1972ca',
        justifyContent: 'center',
        alignItems: 'center',
    },
    appLogoInitial: {
        fontSize: 22,
        fontWeight: '800',
        color: '#FFFFFF',
    },
    appTitleBlock: {
        flex: 1,
    },
    appTitle: {
        fontSize: 17,
        fontWeight: '700',
        color: '#111827',
    },
    appCompany: {
        fontSize: 13,
        color: '#6B7280',
        marginTop: 2,
    },
    appStatusPill: {
        paddingHorizontal: 14,
        paddingVertical: 6,
        borderRadius: 8,
    },
    appStatusText: {
        fontSize: 12,
        fontWeight: '600',
    },
    appLocationRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 14,
    },
    appLocationText: {
        flex: 1,
        fontSize: 13,
        color: '#6B7280',
    },
    appChipsRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 10,
        marginTop: 14,
    },
    appChip: {
        backgroundColor: '#F1F3F5',
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 8,
    },
    appChipText: {
        fontSize: 13,
        fontWeight: '500',
        color: '#374151',
    },

    container: {
        flex: 1,
        backgroundColor: '#F8FAFB',
    },

    // ── Header ──
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingBottom: 14,
        backgroundColor: '#FFFFFF',
    },
    headerIconBtn: {
        width: 38,
        height: 38,
        justifyContent: 'center',
        alignItems: 'center',
    },
    headerTitle: {
        fontSize: 18,
        fontWeight: '700',
        color: '#1F2937',
        flex: 1,
        textAlign: 'center',
    },

    // ── Search ──
    searchWrapper: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F3F4F6',
        borderRadius: 14,
        marginHorizontal: 18,
        marginTop: 14,
        marginBottom: 14,
        paddingHorizontal: 14,
        paddingVertical: 12,
    },
    searchIcon: {
        marginRight: 10,
    },
    searchInput: {
        flex: 1,
        fontSize: 14,
        color: '#1F2937',
        padding: 0,
    },

    // ── Tabs ──
    // Fixed height so the horizontal ScrollView can't collapse or clip the chips
    // on either platform.
    tabsContainer: {
        flexGrow: 0,
        flexShrink: 0,
        height: 48,
        marginBottom: 6,
    },
    tabsScroll: {
        paddingHorizontal: 18,
        gap: 10,
        alignItems: 'center',
    },
    tabChip: {
        height: 38,
        minWidth: 64,
        paddingHorizontal: 18,
        borderRadius: 19,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E5E7EB',
        justifyContent: 'center',
        alignItems: 'center',
        flexShrink: 0,
    },
    activeTabChip: {
        backgroundColor: '#1972ca',
        borderColor: '#1972ca',
    },
    tabChipText: {
        fontSize: 14,
        fontWeight: '500',
        color: '#6B7280',
    },
    activeTabChipText: {
        color: '#FFFFFF',
        fontWeight: '600',
    },

    // ── List ──
    listContent: {
        paddingHorizontal: 18,
        paddingBottom: 100,
        paddingTop: 4,
    },
    sectionTitle: {
        fontSize: 17,
        fontWeight: '700',
        color: '#1F2937',
        marginBottom: 14,
        marginTop: 4,
    },

    // ── Applicant Card ──
    card: {
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        paddingHorizontal: 16,
        paddingTop: 16,
        paddingBottom: 14,
        marginBottom: 12,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 8,
        elevation: 2,
    },
    cardTop: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 14,
    },
    avatar: {
        width: 52,
        height: 52,
        borderRadius: 26,
        marginRight: 12,
    },
    avatarFallback: {
        justifyContent: 'center',
        alignItems: 'center',
    },
    avatarInitials: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '700',
    },
    nameBlock: {
        flex: 1,
    },
    applicantName: {
        fontSize: 16,
        fontWeight: '700',
        color: '#1F2937',
        marginBottom: 3,
    },
    applicantRole: {
        fontSize: 13,
        color: '#6B7280',
    },
    companyText: {
        fontSize: 12,
        color: '#4B5563',
        marginTop: 2,
    },
    dateText: {
        fontSize: 11,
        color: '#9CA3AF',
        marginTop: 2,
    },
    statusBadge: {
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 8,
        borderWidth: 1,
    },
    statusText: {
        fontSize: 10,
        fontWeight: '800',
        letterSpacing: 0.3,
    },

    divider: {
        height: 1,
        backgroundColor: '#F3F4F6',
        marginBottom: 12,
    },

    cardBottom: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    locationRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
    },
    locationText: {
        fontSize: 13,
        color: '#9CA3AF',
    },
    viewDetails: {
        fontSize: 13,
        fontWeight: '700',
        color: '#1972ca',
    },
    cardActions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
    },
    messageIconBtn: {
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: '#EBF5FF',
        alignItems: 'center',
        justifyContent: 'center',
    },

    // ── Empty State ──
    emptyState: {
        alignItems: 'center',
        marginTop: 80,
    },
    emptyStateText: {
        marginTop: 14,
        fontSize: 15,
        color: '#9CA3AF',
    },
    unauthenticatedContainer: {
        flex: 1,
        backgroundColor: '#FFFFFF',
        justifyContent: 'center',
        paddingHorizontal: 24,
    },
    unauthenticatedContent: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    unauthenticatedIconWrap: {
        width: 120,
        height: 120,
        borderRadius: 60,
        backgroundColor: '#F0F7FF',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 24,
    },
    unauthenticatedTitle: {
        fontSize: 24,
        fontWeight: '800',
        color: '#111827',
        marginBottom: 12,
    },
    unauthenticatedDesc: {
        fontSize: 15,
        color: '#6B7280',
        textAlign: 'center',
        lineHeight: 22,
        marginBottom: 32,
    },
    authButtonPrimary: {
        backgroundColor: '#1972ca',
        width: '100%',
        height: 56,
        borderRadius: 14,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 14,
        shadowColor: '#1972ca',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.2,
        shadowRadius: 8,
        elevation: 3,
    },
    authButtonTextPrimary: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '700',
    },
    authButtonSecondary: {
        backgroundColor: '#FFFFFF',
        width: '100%',
        height: 56,
        borderRadius: 14,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1.5,
        borderColor: '#E5E7EB',
    },
    authButtonTextSecondary: {
        color: '#4B5563',
        fontSize: 16,
        fontWeight: '700',
    },
});

export default ApplicationsScreen;
