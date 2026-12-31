import React, { useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    FlatList,
    Modal,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import jobService, { Job } from '../../services/jobService';
import {
    currentUserId,
    loadEmployerJobs,
    saveEmployerJobs,
} from '../../services/employerJobsCache';
import api from '../../services/api';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Text as UiText } from '@/components/ui/text';
import Header from '../../components/Header';

type DashboardTab = 'Overview' | 'Jobs' | 'Applications' | 'Interviews';

interface InterviewItem {
    id: string;
    applicantName: string;
    jobTitle: string;
    date: string;
    time: string;
    venue: string;
    group: 'Today' | 'Tomorrow' | 'Upcoming';
}

const getExpiryLabel = (expiresAt?: string): { text: string; urgent: boolean } | null => {
    if (!expiresAt) return null;
    const target = new Date(expiresAt).getTime();
    if (isNaN(target)) return null;
    const diffMs = target - Date.now();
    if (diffMs <= 0) return { text: 'Expired', urgent: true };
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    if (diffHours < 24) {
        return { text: `Expires in ${Math.max(1, diffHours)} hours`, urgent: true };
    }
    const diffDays = Math.ceil(diffHours / 24);
    return { text: `Expires in ${diffDays} day${diffDays !== 1 ? 's' : ''}`, urgent: diffDays <= 3 };
};

const EmployerDashboardScreen: React.FC = () => {
    const navigation = useNavigation<any>();
    const [loading, setLoading] = useState(true);
    const [jobs, setJobs] = useState<Job[]>([]);
    const [applicantsByJob, setApplicantsByJob] = useState<Record<string, any[]>>({});
    const [interviews, setInterviews] = useState<InterviewItem[]>([]);
    const [refreshing, setRefreshing] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [activeTab, setActiveTab] = useState<DashboardTab>('Overview');
    const [selectedJobView, setSelectedJobView] = useState<Job | null>(null);

    const filteredJobs = jobs.filter((job) => {
        const query = searchQuery.trim().toLowerCase();
        if (!query) return true;
        return (
            job.position_vacant?.toLowerCase().includes(query) ||
            (job as any).title?.toLowerCase().includes(query) ||
            job.location?.toLowerCase().includes(query)
        );
    });

    const allApplications = useMemo(() => {
        const list: Array<{ job: Job; app: any }> = [];
        jobs.forEach((job) => {
            (applicantsByJob[job.id] || []).forEach((app) => {
                list.push({ job, app });
            });
        });
        return list.sort((a, b) => {
            const ta = new Date(a.app.created_at || 0).getTime();
            const tb = new Date(b.app.created_at || 0).getTime();
            return tb - ta;
        });
    }, [jobs, applicantsByJob]);

    const activeJobsCount = useMemo(
        () => jobs.filter((j) => j.is_active !== false).length,
        [jobs]
    );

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
            fetchInterviews();
            return;
        }

        await fetchEmployerData();
    };

    const fetchInterviews = async () => {
        try {
            const res = await api.get('/interviews/my');
            const raw = res.data?.data || res.data || [];
            if (Array.isArray(raw)) {
                const todayStr = new Date().toISOString().slice(0, 10);
                const tomorrowStr = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
                setInterviews(
                    raw.map((item: any, idx: number) => {
                        const d = String(item.date || item.interview_date || '');
                        let group: 'Today' | 'Tomorrow' | 'Upcoming' = 'Upcoming';
                        if (d.startsWith(todayStr)) group = 'Today';
                        else if (d.startsWith(tomorrowStr)) group = 'Tomorrow';
                        return {
                            id: String(item.id || idx),
                            applicantName: item.applicant_name || item.worker_name || 'Applicant',
                            jobTitle: item.job_title || 'Job Opportunity',
                            date: d || 'TBD',
                            time: item.time || item.interview_time || 'TBD',
                            venue: item.venue || 'On-site / Phone',
                            group,
                        };
                    })
                );
            }
        } catch {
            // Backend /interviews endpoint may not be deployed yet
            setInterviews([]);
        }
    };

    const handlePostJob = () => {
        navigation.navigate('CreateJob');
    };

    const fetchEmployerData = async (isRefreshing = false) => {
        try {
            if (!isRefreshing) setLoading(true);
            const userId = await currentUserId();
            if (!userId) return;

            const allJobs = await jobService.getJobs();
            const myJobs = allJobs.filter((j) => j.employer_id === userId);
            setJobs(myJobs);

            const applicantsEntries = await Promise.all(
                myJobs.map(async (job) => {
                    const applicants = await jobService.getJobApplicants(job.id);
                    return [job.id, applicants] as const;
                })
            );
            const byJob = Object.fromEntries(applicantsEntries);
            setApplicantsByJob(byJob);

            await saveEmployerJobs(userId, { jobs: myJobs, applicantsByJob: byJob });
            await fetchInterviews();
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
            `Are you sure you want to delete "${(job as any).title || job.position_vacant}"? This cannot be undone.`,
            [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: () => deleteJob(job.id) },
            ]
        );
    };

    const deleteJob = async (jobId: string) => {
        try {
            setLoading(true);
            await jobService.deleteJob(jobId);
            const remaining = jobs.filter((j) => j.id !== jobId);
            setJobs(remaining);
            const userId = await currentUserId();
            if (userId) {
                const { [jobId]: _removed, ...restApplicants } = applicantsByJob;
                await saveEmployerJobs(userId, { jobs: remaining, applicantsByJob: restApplicants });
            }
            Alert.alert('Success', 'Job deleted successfully.');
        } catch (error: any) {
            Alert.alert('Error', error?.message || 'Failed to delete job.');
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
        const expiry = getExpiryLabel((item as any).expires_at);
        const viewsCount = (item as any).views_count ?? (item as any).views ?? 0;
        const MAX_AVATARS = 5;

        return (
            <TouchableOpacity
                style={styles.jobCard}
                activeOpacity={0.9}
                onPress={() => openApplicants(item)}
            >
                <View style={styles.cardTopRow}>
                    <Text style={styles.jobTitle} numberOfLines={2}>
                        {title}
                    </Text>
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

                {expiry ? (
                    <View style={[styles.expiryBanner, expiry.urgent && styles.expiryBannerUrgent]}>
                        <Ionicons name="time-outline" size={14} color={expiry.urgent ? '#DC2626' : '#D97706'} />
                        <Text style={[styles.expiryText, expiry.urgent && styles.expiryTextUrgent]}>{expiry.text}</Text>
                    </View>
                ) : null}

                <View style={styles.statsRow}>
                    <View style={styles.statCol}>
                        <Text style={styles.statLabel}>type</Text>
                        <Text style={styles.statValue} numberOfLines={1}>
                            {formatJobType(item.job_type) || '-'}
                        </Text>
                    </View>
                    <View style={styles.statCol}>
                        <Text style={styles.statLabel}>salary</Text>
                        <Text style={styles.statValue} numberOfLines={1}>
                            {item.salary || '-'}
                        </Text>
                    </View>
                    <View style={styles.statCol}>
                        <Text style={styles.statLabel}>views</Text>
                        <Text style={styles.statValue} numberOfLines={1}>
                            {viewsCount}
                        </Text>
                    </View>
                </View>

                <View style={styles.cardDivider} />

                <View style={styles.bottomRow}>
                    <View style={styles.applicantsBlock}>
                        <Text style={styles.statLabel}>applicants</Text>
                        {applicants.length === 0 ? (
                            <Text style={styles.noApplicantsText}>No applicants yet</Text>
                        ) : (
                            <View style={styles.avatarStack}>
                                {applicants.slice(0, MAX_AVATARS).map((app, idx) => {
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
                            onPress={() => setSelectedJobView(item)}
                            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                            accessibilityLabel="Job details"
                        >
                            <Ionicons name="eye-outline" size={20} color="#1972ca" />
                        </TouchableOpacity>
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

    const renderOverview = () => (
        <ScrollView
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#1972ca']} />}
        >
            {/* 3 KPI Cards */}
            <View style={styles.kpiRow}>
                <View style={styles.kpiCard}>
                    <Text style={styles.kpiNumber}>{activeJobsCount}</Text>
                    <Text style={styles.kpiLabel}>Active Jobs</Text>
                </View>
                <View style={styles.kpiCard}>
                    <Text style={styles.kpiNumber}>{allApplications.length}</Text>
                    <Text style={styles.kpiLabel}>Applications</Text>
                </View>
                <View style={styles.kpiCard}>
                    <Text style={styles.kpiNumber}>{interviews.length}</Text>
                    <Text style={styles.kpiLabel}>Interviews</Text>
                </View>
            </View>

            {/* Quick Post CTA */}
            <TouchableOpacity style={styles.quickPostBanner} onPress={handlePostJob}>
                <View style={styles.quickPostLeft}>
                    <Ionicons name="add-circle" size={28} color="#FFFFFF" />
                    <View style={{ marginLeft: 12 }}>
                        <Text style={styles.quickPostTitle}>Post a New Opportunity</Text>
                        <Text style={styles.quickPostSub}>Reach verified workers nearby</Text>
                    </View>
                </View>
                <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
            </TouchableOpacity>

            {/* New Applications */}
            <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>New Applications</Text>
                {allApplications.length > 0 && (
                    <TouchableOpacity onPress={() => setActiveTab('Applications')}>
                        <Text style={styles.seeAllLink}>See all</Text>
                    </TouchableOpacity>
                )}
            </View>
            {allApplications.length === 0 ? (
                <View style={styles.emptyCard}>
                    <Text style={styles.emptyCardText}>No applications received yet.</Text>
                </View>
            ) : (
                allApplications.slice(0, 4).map(({ job, app }, idx) => (
                    <TouchableOpacity
                        key={app.id || idx}
                        style={styles.appSummaryCard}
                        onPress={() => openApplicants(job)}
                    >
                        <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <Text style={styles.appName}>{app.users?.full_name || 'Applicant'}</Text>
                                {(!app.status || app.status === 'pending') && (
                                    <View style={styles.newPill}>
                                        <Text style={styles.newPillText}>NEW</Text>
                                    </View>
                                )}
                            </View>
                            <Text style={styles.appJobTitle} numberOfLines={1}>
                                Applied for {(job as any).title || job.position_vacant}
                            </Text>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
                    </TouchableOpacity>
                ))
            )}

            {/* Upcoming Interviews */}
            <Text style={[styles.sectionTitle, { marginTop: 20 }]}>Upcoming Interviews</Text>
            {renderInterviewsContent()}
        </ScrollView>
    );

    const renderInterviewsContent = () => {
        if (interviews.length === 0) {
            return (
                <View style={styles.emptyCard}>
                    <Text style={styles.emptyCardText}>No interviews scheduled yet.</Text>
                </View>
            );
        }

        const groups: Array<'Today' | 'Tomorrow' | 'Upcoming'> = ['Today', 'Tomorrow', 'Upcoming'];
        return (
            <View>
                {groups.map((group) => {
                    const items = interviews.filter((i) => i.group === group);
                    if (items.length === 0) return null;
                    return (
                        <View key={group} style={{ marginBottom: 14 }}>
                            <Text style={styles.groupLabel}>{group}</Text>
                            {items.map((item) => (
                                <View key={item.id} style={styles.interviewCard}>
                                    <View style={styles.interviewIcon}>
                                        <Ionicons name="calendar-outline" size={20} color="#1972ca" />
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={styles.appName}>{item.applicantName}</Text>
                                        <Text style={styles.appJobTitle}>{item.jobTitle}</Text>
                                        <Text style={styles.interviewMeta}>
                                            {item.date} • {item.time} • {item.venue}
                                        </Text>
                                    </View>
                                </View>
                            ))}
                        </View>
                    );
                })}
            </View>
        );
    };

    const renderApplicationsTab = () => (
        <FlatList
            data={allApplications}
            keyExtractor={(item, idx) => String(item.app.id || idx)}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#1972ca']} />}
            renderItem={({ item: { job, app } }) => (
                <TouchableOpacity style={styles.appSummaryCard} onPress={() => openApplicants(job)}>
                    <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <Text style={styles.appName}>{app.users?.full_name || 'Applicant'}</Text>
                            {(!app.status || app.status === 'pending') && (
                                <View style={styles.newPill}>
                                    <Text style={styles.newPillText}>NEW</Text>
                                </View>
                            )}
                        </View>
                        <Text style={styles.appJobTitle}>{(job as any).title || job.position_vacant}</Text>
                        <Text style={styles.interviewMeta}>Status: {app.status || 'pending'}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
                </TouchableOpacity>
            )}
            ListEmptyComponent={
                <View style={styles.emptyCard}>
                    <Text style={styles.emptyCardText}>No applications yet.</Text>
                </View>
            }
        />
    );

    const selectedBenefits: string[] = useMemo(() => {
        if (!selectedJobView) return [];
        const raw = (selectedJobView as any).benefits;
        if (Array.isArray(raw)) return raw;
        if (typeof raw === 'string' && raw.trim()) return raw.split(',').map((s) => s.trim()).filter(Boolean);
        return [];
    }, [selectedJobView]);

    return (
        <View style={styles.container}>
            <Header
                title="Employer Dashboard"
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showSettings={false}
                showNotification={false}
                rightElement={
                    <View style={styles.headerSearchWrapper}>
                        <Ionicons name="search-outline" size={16} color="#FFFFFF" />
                        <TextInput
                            style={styles.headerSearchInput}
                            placeholder="Search jobs"
                            placeholderTextColor="rgba(255,255,255,0.75)"
                            value={searchQuery}
                            onChangeText={setSearchQuery}
                        />
                    </View>
                }
            />

            {/* 4 Dashboard Tabs */}
            <View style={styles.tabBar}>
                {(['Overview', 'Jobs', 'Applications', 'Interviews'] as DashboardTab[]).map((tab) => {
                    const active = activeTab === tab;
                    return (
                        <TouchableOpacity
                            key={tab}
                            style={[styles.tabPill, active && styles.tabPillActive]}
                            onPress={() => setActiveTab(tab)}
                        >
                            <Text style={[styles.tabPillText, active && styles.tabPillTextActive]}>{tab}</Text>
                        </TouchableOpacity>
                    );
                })}
            </View>

            {loading ? (
                <View style={styles.center}>
                    <ActivityIndicator size="large" color="#1972ca" />
                </View>
            ) : activeTab === 'Overview' ? (
                renderOverview()
            ) : activeTab === 'Applications' ? (
                renderApplicationsTab()
            ) : activeTab === 'Interviews' ? (
                <ScrollView
                    contentContainerStyle={styles.listContent}
                    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#1972ca']} />}
                >
                    {renderInterviewsContent()}
                </ScrollView>
            ) : (
                <View style={{ flex: 1 }}>
                    <FlatList
                        data={filteredJobs}
                        keyExtractor={(item) => item.id}
                        renderItem={renderJobItem}
                        contentContainerStyle={styles.listContent}
                        ListHeaderComponent={
                            filteredJobs.length > 0 ? <Text style={styles.sectionTitle}>Recent Postings</Text> : undefined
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
                                    {searchQuery
                                        ? 'Try a different search term'
                                        : 'Start hiring by posting your first job listing'}
                                </Text>
                                {!searchQuery && (
                                    <TouchableOpacity style={styles.postButton} onPress={handlePostJob}>
                                        <Text style={styles.postButtonText}>Post a Job</Text>
                                    </TouchableOpacity>
                                )}
                            </View>
                        }
                    />
                </View>
            )}

            {/* Single Job View Modal (Views count & Benefits) */}
            <Modal
                visible={!!selectedJobView}
                transparent
                animationType="slide"
                onRequestClose={() => setSelectedJobView(null)}
            >
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalSheet}>
                        <View style={styles.modalHeader}>
                            <Text style={styles.modalTitle}>
                                {(selectedJobView as any)?.title || selectedJobView?.position_vacant || 'Job Overview'}
                            </Text>
                            <TouchableOpacity onPress={() => setSelectedJobView(null)}>
                                <Ionicons name="close" size={24} color="#334155" />
                            </TouchableOpacity>
                        </View>
                        <ScrollView contentContainerStyle={{ padding: 20 }}>
                            <View style={styles.singleStatsRow}>
                                <View style={styles.singleStatBox}>
                                    <Ionicons name="eye-outline" size={18} color="#1972ca" />
                                    <Text style={styles.singleStatVal}>
                                        {(selectedJobView as any)?.views_count ?? (selectedJobView as any)?.views ?? 0} views
                                    </Text>
                                </View>
                                <View style={styles.singleStatBox}>
                                    <Ionicons name="people-outline" size={18} color="#1972ca" />
                                    <Text style={styles.singleStatVal}>
                                        {(selectedJobView ? applicantsByJob[selectedJobView.id]?.length : 0) || 0} applicants
                                    </Text>
                                </View>
                            </View>

                            <Text style={styles.benefitsHeading}>BENEFITS</Text>
                            {selectedBenefits.length > 0 ? (
                                selectedBenefits.map((b, i) => (
                                    <View key={i} style={styles.benefitItem}>
                                        <Ionicons name="checkmark-circle" size={16} color="#16A34A" />
                                        <Text style={styles.benefitText}>{b}</Text>
                                    </View>
                                ))
                            ) : (
                                <Text style={styles.emptyCardText}>No specific benefits listed for this role.</Text>
                            )}

                            <TouchableOpacity
                                style={[styles.postButton, { marginTop: 20, alignItems: 'center' }]}
                                onPress={() => {
                                    const job = selectedJobView;
                                    setSelectedJobView(null);
                                    if (job) openApplicants(job);
                                }}
                            >
                                <Text style={styles.postButtonText}>View Applicants</Text>
                            </TouchableOpacity>
                        </ScrollView>
                    </View>
                </View>
            </Modal>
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
        width: 145,
        gap: 6,
    },
    headerSearchInput: {
        flex: 1,
        fontSize: 13,
        color: '#FFFFFF',
        padding: 0,
    },
    tabBar: {
        flexDirection: 'row',
        backgroundColor: '#FFFFFF',
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: '#E2E8F0',
        gap: 6,
    },
    tabPill: {
        flex: 1,
        paddingVertical: 8,
        borderRadius: 999,
        alignItems: 'center',
        backgroundColor: '#F1F5F9',
    },
    tabPillActive: {
        backgroundColor: '#1972ca',
    },
    tabPillText: {
        fontSize: 12,
        fontWeight: '600',
        color: '#475569',
    },
    tabPillTextActive: {
        color: '#FFFFFF',
    },
    kpiRow: {
        flexDirection: 'row',
        gap: 10,
        marginBottom: 16,
    },
    kpiCard: {
        flex: 1,
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        padding: 14,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    kpiNumber: {
        fontSize: 22,
        fontWeight: '800',
        color: '#1972ca',
    },
    kpiLabel: {
        fontSize: 12,
        color: '#64748B',
        marginTop: 4,
        fontWeight: '600',
    },
    quickPostBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: '#1972ca',
        borderRadius: 16,
        padding: 16,
        marginBottom: 20,
    },
    quickPostLeft: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    quickPostTitle: {
        color: '#FFFFFF',
        fontSize: 15,
        fontWeight: '700',
    },
    quickPostSub: {
        color: '#DBEAFE',
        fontSize: 12,
        marginTop: 2,
    },
    sectionHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    seeAllLink: {
        color: '#1972ca',
        fontSize: 13,
        fontWeight: '600',
        marginBottom: 14,
    },
    appSummaryCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FFFFFF',
        borderRadius: 14,
        padding: 14,
        marginBottom: 10,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    appName: {
        fontSize: 15,
        fontWeight: '700',
        color: '#0F172A',
    },
    appJobTitle: {
        fontSize: 13,
        color: '#64748B',
        marginTop: 2,
    },
    newPill: {
        backgroundColor: '#DCFCE7',
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 999,
    },
    newPillText: {
        fontSize: 10,
        fontWeight: '800',
        color: '#16A34A',
    },
    groupLabel: {
        fontSize: 12,
        fontWeight: '700',
        color: '#64748B',
        textTransform: 'uppercase',
        marginBottom: 8,
    },
    interviewCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FFFFFF',
        borderRadius: 14,
        padding: 14,
        marginBottom: 8,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    interviewIcon: {
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: '#EFF6FF',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 12,
    },
    interviewMeta: {
        fontSize: 12,
        color: '#475569',
        marginTop: 4,
    },
    emptyCard: {
        backgroundColor: '#FFFFFF',
        borderRadius: 14,
        padding: 18,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    emptyCardText: {
        color: '#64748B',
        fontSize: 13,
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
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: 10,
        marginBottom: 10,
    },
    jobTitle: {
        flex: 1,
        fontSize: 18,
        fontWeight: '800',
        color: '#111827',
    },
    pillsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    expiryBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: '#FEF3C7',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 8,
        alignSelf: 'flex-start',
        marginBottom: 12,
    },
    expiryBannerUrgent: {
        backgroundColor: '#FEE2E2',
    },
    expiryText: {
        fontSize: 12,
        fontWeight: '600',
        color: '#B45309',
    },
    expiryTextUrgent: {
        color: '#DC2626',
    },
    statsRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        gap: 12,
        marginBottom: 16,
    },
    statCol: {
        flex: 1,
    },
    statLabel: {
        fontSize: 12,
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
        marginBottom: 14,
    },
    bottomRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
    },
    applicantsBlock: {
        flex: 1,
    },
    avatarStack: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 6,
    },
    avatarStackItem: {
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: '#1972ca',
        borderWidth: 2,
        borderColor: '#FFFFFF',
        justifyContent: 'center',
        alignItems: 'center',
        overflow: 'hidden',
    },
    avatarOverlap: {
        marginLeft: -10,
    },
    avatarStackInitial: {
        fontSize: 13,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    avatarStackMore: {
        backgroundColor: '#E5E7EB',
    },
    avatarStackMoreText: {
        fontSize: 11,
        color: '#374151',
    },
    noApplicantsText: {
        fontSize: 13,
        color: '#9CA3AF',
        marginTop: 6,
    },
    actionsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 16,
    },
    center: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    emptyState: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingTop: 60,
        paddingHorizontal: 40,
    },
    emptyIconContainer: {
        width: 100,
        height: 100,
        borderRadius: 50,
        backgroundColor: '#F3F4F6',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 20,
    },
    emptyTitle: {
        fontSize: 20,
        fontWeight: 'bold',
        color: '#1F2937',
        marginBottom: 8,
    },
    emptySubtitle: {
        fontSize: 15,
        color: '#6B7280',
        textAlign: 'center',
        lineHeight: 22,
        marginBottom: 24,
    },
    postButton: {
        backgroundColor: '#1972ca',
        paddingHorizontal: 28,
        paddingVertical: 14,
        borderRadius: 12,
    },
    postButtonText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '700',
    },
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(15, 23, 42, 0.5)',
        justifyContent: 'flex-end',
    },
    modalSheet: {
        backgroundColor: '#FFFFFF',
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        maxHeight: '75%',
        paddingBottom: 24,
    },
    modalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: 20,
        borderBottomWidth: 1,
        borderBottomColor: '#F1F5F9',
    },
    modalTitle: {
        fontSize: 18,
        fontWeight: '800',
        color: '#0F172A',
        flex: 1,
        marginRight: 10,
    },
    singleStatsRow: {
        flexDirection: 'row',
        gap: 12,
        marginBottom: 20,
    },
    singleStatBox: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: '#EFF6FF',
        padding: 12,
        borderRadius: 12,
    },
    singleStatVal: {
        fontSize: 14,
        fontWeight: '700',
        color: '#1E293B',
    },
    benefitsHeading: {
        fontSize: 12,
        fontWeight: '800',
        color: '#64748B',
        letterSpacing: 1,
        marginBottom: 10,
    },
    benefitItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: 8,
    },
    benefitText: {
        fontSize: 14,
        color: '#1E293B',
    },
});

export default EmployerDashboardScreen;
