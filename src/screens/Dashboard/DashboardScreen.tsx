// src/screens/Dashboard/DashboardScreen.tsx
import React, { useState, useEffect } from 'react';
import {
    StyleSheet,
    View,
    Text,
    TouchableOpacity,
    TextInput,
    Dimensions,
    FlatList,
    Alert,
    Modal,
    ScrollView,
    RefreshControl,
    Image,
    ImageSourcePropType,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { StackNavigationProp } from '@react-navigation/stack';
import { CompositeNavigationProp, useNavigation, useFocusEffect } from '@react-navigation/native';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, withSequence, withDelay, FadeInUp, FadeOutUp } from 'react-native-reanimated';
import jobService, { Job } from '../../services/jobService';
import authService from '../../services/authService';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { AppStackParamList, MainTabParamList } from '../../navigation/types';
import ApplyModal from '../../components/ApplyModal';
import NotificationBellIcon from '../../components/NotificationBellIcon';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Text as UiText } from '@/components/ui/text';

type DashboardNavigationProp = CompositeNavigationProp<
    BottomTabNavigationProp<MainTabParamList, 'Jobs'>,
    StackNavigationProp<AppStackParamList>
>;

interface JobType {
    id: string;
    title: string;
    company: string;
    location: string;
    salary: string;
    type: string;
    description: string;
    category: string;
    email: string;
    phone: string;
    postedAt: string;
    imageUrl?: string;
    tags?: string[];
    hasApprentice?: boolean;
    requirements?: string[];
    employerId?: string;
    // profile photo of the person who posted the job
    posterPhoto?: string;
}

import DashboardSkeleton from '../../components/DashboardSkeleton';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// Shown under the search bar to guests only - short WakaJob-focused tips.
const DASHBOARD_TIPS = [
    {
        title: 'Find the perfect job for you',
        description: 'Search and apply to trusted local jobs across every trade, right from your phone.',
        icon: 'briefcase' as const,
    },
    {
        title: 'Get noticed by employers',
        description: 'Create a free account and complete your profile to get matched with the right opportunities faster.',
        icon: 'bulb' as const,
    },
];

const DashboardScreen: React.FC = () => {
    const { user, logout, refreshUser, isAuthenticated } = useAuth();
    const { refreshUnread } = useNotifications();
    
    useFocusEffect(
        React.useCallback(() => {
            refreshUser();
            fetchJobs(); // Ensure jobs are refreshed when screen is focused
            return () => {};
        }, [])
    );
    const navigation = useNavigation<DashboardNavigationProp>();
    
    // Floating Action Button for Employers with verification check
    const handleFabPress = () => {
        const status = String(user?.verification_status || '').toLowerCase();
        const isVerified = user?.is_verified || status === 'approved' || status === 'verified';

        if (isVerified) {
            navigation.navigate('CreateJob');
        } else if (status === 'pending') {
            navigation.navigate('VerificationPending');
        } else {
            navigation.navigate('EmployerVerification');
        }
    };
    
    const insets = useSafeAreaInsets();
    const [searchQuery, setSearchQuery] = useState('');
    const [savedJobsList, setSavedJobsList] = useState<string[]>([]);
    const [allJobs, setAllJobs] = useState<JobType[]>([]);
    const [filteredJobs, setFilteredJobs] = useState<JobType[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [profile, setProfile] = useState<any>(null);
    const [showFilterDropdown, setShowFilterDropdown] = useState(false);
    const [selectedLocation, setSelectedLocation] = useState('');
    const [customLocation, setCustomLocation] = useState('');
    const [showApplyModal, setShowApplyModal] = useState(false);
    const [applyingJob, setApplyingJob] = useState<JobType | null>(null);
    const [defaultAppType, setDefaultAppType] = useState<'professional' | 'apprentice'>('professional');
    const [tipPageIndex, setTipPageIndex] = useState(0);
    
    // Debounced search and location (500ms delay)
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [debouncedLocation, setDebouncedLocation] = useState('');

    useEffect(() => {
        const handler = setTimeout(() => {
            setDebouncedSearch(searchQuery);
            setDebouncedLocation(customLocation);
        }, 500);
        return () => clearTimeout(handler);
    }, [searchQuery, customLocation]);

    const BAMENDA_LOCATIONS = [
        'Molyko, Buea',
        'Mile 4, Bamenda',
        'Commercial Avenue',
        'Nkwen, Bamenda',
        'Up Station, Bamenda'
    ];

    // Toast Animation State
    const toastTranslateY = useSharedValue(200);
    const [toastMessage, setToastMessage] = useState('');

    const showToast = (message: string) => {
        setToastMessage(message);
        toastTranslateY.value = withSequence(
            withTiming(0, { duration: 300 }),
            withDelay(1200, withTiming(200, { duration: 300 }))
        );
    };

    const toastStyle = useAnimatedStyle(() => ({
        transform: [{ translateY: toastTranslateY.value }],
    }));

    useEffect(() => {
        const loadProfile = async () => {
            try {
                if (user) {
                    setProfile(user);
                }
            } catch (error) {
                console.error('Error loading dashboard profile:', error);
            }
        };
        loadProfile();
    }, [user]);

    const getInitials = (name: string) => {
        if (!name) return 'U';
        const parts = name.trim().split(/\s+/);
        if (parts.length === 0) return 'U';
        if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
        return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
    };

    const displayName = profile?.full_name || user?.full_name || 'User';
    const avatarInitials = getInitials(displayName);

    const fetchJobs = async (isRefreshing = false, showSkeleton = false) => {
        try {
            if (showSkeleton) setLoading(true);
            
            // Prepare Query Params
            const apiParams: any = {};
            if (debouncedSearch.trim()) apiParams.search = debouncedSearch;

            // Prefer the tapped preset chip; fall back to freehand-typed text.
            // (Previously checked `selectedLocation === 'Custom'`, but nothing
            // ever set that literal sentinel, so typed locations never made
            // it into the request.)
            const locationToUse = selectedLocation || debouncedLocation;
            if (locationToUse.trim()) apiParams.location = locationToUse;

            const fetchedJobs = await jobService.getJobs(apiParams);

            const mappedJobs: JobType[] = fetchedJobs.map(job => {
                const category = (job.category || '').toLowerCase();
                const title = job.title || job.position_vacant || job.category || 'Professional Trade';
                
                return {
                    id: job.id,
                    title: title,
                    company: job.users?.full_name || 'Private Employer',
                    location: job.location || 'Not specified',
                    salary: job.salary || 'Competitive',
                    type: job.job_type || 'Full-time',
                    description: job.description,
                    category: job.category,
                    email: job.users?.email || '',
                    phone: job.users?.profiles?.phone_number || '',
                    postedAt: job.created_at,
                    imageUrl: job.image_url || job.job_image,
                    requirements: job.qualifications ? job.qualifications.split(',') : [],
                    employerId: job.employer_id,
                    posterPhoto: job.users?.profiles?.profile_image_url || undefined,
                };
            });

            // Filter: only show jobs that have an uploaded image, and never show the
            // current user their own postings - the browse feed is for applying to
            // other people's jobs, not for seeing your own listings.
            const jobsWithImages = mappedJobs.filter(job => !!job.imageUrl && job.employerId !== user?.id);

            setAllJobs(jobsWithImages);
            setFilteredJobs(jobsWithImages);
        } catch (error) {
            console.error('Error fetching jobs:', error);
            if (!isRefreshing) {
                setAllJobs([]);
                setFilteredJobs([]);
            }
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    useEffect(() => {
        // Initial load shows skeleton, subsequent filter updates don't (smoother UX)
        const isInitialLoad = allJobs.length === 0 && !debouncedSearch && !selectedLocation && !debouncedLocation;
        fetchJobs(false, isInitialLoad);
    }, [debouncedSearch, selectedLocation, debouncedLocation]);

    const loadSavedJobs = React.useCallback(() => {
        if (!isAuthenticated) {
            setSavedJobsList([]);
            return;
        }
        jobService.getSavedJobs(user?.id).then((saved: any[]) => {
            setSavedJobsList((saved || []).map((j: any) => j.id || j._id));
        });
    }, [isAuthenticated, user?.id]);

    useEffect(() => {
        loadSavedJobs();
    }, [loadSavedJobs]);

    // Re-sync the saved-jobs state whenever this screen regains focus, so
    // saving/unsaving from the Saved Jobs page is reflected on the bookmark
    // icons here instead of showing stale state from the last mount.
    useFocusEffect(
        React.useCallback(() => {
            loadSavedJobs();
        }, [loadSavedJobs])
    );

    const onRefresh = React.useCallback(async () => {
        setRefreshing(true);
        try {
            await Promise.all([
                fetchJobs(true),
                refreshUser()
            ]);
        } catch (error) {
            console.error('Refresh error:', error);
        } finally {
            setRefreshing(false);
        }
    }, [debouncedSearch, selectedLocation, customLocation, refreshUser]);

    // Re-narrows the already-fetched job list on-device for both search and
    // location, rather than trusting the backend's /jobs query params alone -
    // the backend doesn't currently filter by `location` at all, so without
    // this the location chips/custom input had no visible effect.
    useEffect(() => {
        let result = allJobs;

        if (searchQuery.trim()) {
            const query = searchQuery.toLowerCase();
            result = result.filter(job =>
                job.title.toLowerCase().includes(query) ||
                job.company.toLowerCase().includes(query) ||
                job.description.toLowerCase().includes(query)
            );
        }

        const activeLocation = selectedLocation || customLocation;
        if (activeLocation.trim()) {
            const loc = activeLocation.toLowerCase();
            result = result.filter(job => job.location.toLowerCase().includes(loc));
        }

        setFilteredJobs(result);
    }, [searchQuery, allJobs, selectedLocation, customLocation]);

    if (loading) return <DashboardSkeleton />;

    const handleSaveJob = async (job: JobType) => {
        if (!isAuthenticated) {
            Alert.alert(
                "Authentication Required",
                "Please sign up or log in to save jobs.",
                [
                    { text: "Cancel", style: "cancel" },
                    { text: "Sign Up", onPress: () => navigation.navigate('Signup') },
                    { text: "Log In", onPress: () => navigation.navigate('Login') }
                ]
            );
            return;
        }
        try {
            if (savedJobsList.includes(job.id)) {
                setSavedJobsList(prev => prev.filter(id => id !== job.id));
                showToast("Job removed from saved");
                await jobService.unsaveJob(job.id, user?.id);
            } else {
                setSavedJobsList(prev => [...prev, job.id]);
                showToast("Job saved successfully");
                await jobService.saveJob(job, user?.id);
            }
        } catch (error) {
            console.error('Error saving job:', error);
        }
    };

    const isJobSaved = (jobId: string) => savedJobsList.includes(jobId);

    const getCompanyColor = (initial: string) => {
        const colors = ['#E0F2FE', '#FEE2E2', '#F0FDF4', '#FEF3C7', '#F3E8FF'];
        const charCode = initial.charCodeAt(0);
        return colors[charCode % colors.length];
    };

    const getIconColor = (initial: string) => {
        const colors = ['#0284C7', '#DC2626', '#16A34A', '#D97706', '#9333EA'];
        const charCode = initial.charCodeAt(0);
        return colors[charCode % colors.length];
    };

    const tipCardWidth = SCREEN_WIDTH - 40;

    const renderTipsSection = () => (
        <View style={styles.tipsSection}>
            <View style={styles.tipsSectionHeader}>
                <Text style={styles.tipsSectionTitle}>Tips for you</Text>
            </View>
            <ScrollView
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                onMomentumScrollEnd={(e) => {
                    const index = Math.round(e.nativeEvent.contentOffset.x / tipCardWidth);
                    setTipPageIndex(index);
                }}
            >
                {DASHBOARD_TIPS.map((tip, idx) => (
                    <LinearGradient
                        key={idx}
                        colors={['#1972ca', '#0F5A9E']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={[styles.tipCard, { width: tipCardWidth }]}
                    >
                        <View style={styles.tipCardTextWrap}>
                            <Text style={styles.tipCardTitle}>{tip.title}</Text>
                            <Text style={styles.tipCardDesc}>{tip.description}</Text>
                            <TouchableOpacity
                                style={styles.tipReadMoreBtn}
                                activeOpacity={0.8}
                                onPress={() => navigation.navigate('Signup')}
                            >
                                <Text style={styles.tipReadMoreText}>Get Started</Text>
                            </TouchableOpacity>
                        </View>
                        <View style={styles.tipCardIconWrap}>
                            <Ionicons name={tip.icon} size={54} color="rgba(255,255,255,0.25)" />
                        </View>
                    </LinearGradient>
                ))}
            </ScrollView>
            <View style={styles.tipDotsRow}>
                {DASHBOARD_TIPS.map((_, idx) => (
                    <View key={idx} style={[styles.tipDot, tipPageIndex === idx && styles.tipDotActive]} />
                ))}
            </View>
        </View>
    );

    const formatJobType = (type?: string) =>
        String(type || '')
            .split('-')
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join('-');

    const renderJobItem = ({ item }: { item: JobType }) => {
        const saved = isJobSaved(item.id);
        const typeLabel = formatJobType(item.type);

        return (
            <TouchableOpacity
                style={styles.jobCard}
                activeOpacity={0.9}
                onPress={() => navigation.navigate('JobDetails', { job: item, isSaved: saved })}
            >
                <View style={styles.cardRow}>
                    {/* Left: who posted it, then the details */}
                    <View style={styles.cardLeft}>
                        <View style={styles.posterRow}>
                            <Avatar alt={item.company || 'Employer'} className="size-[46px]">
                                {item.posterPhoto ? <AvatarImage source={{ uri: item.posterPhoto }} /> : null}
                                <AvatarFallback className="bg-[#E8F0FB]">
                                    <UiText className="text-xl font-extrabold text-primary">
                                        {(item.company || '?').charAt(0).toUpperCase()}
                                    </UiText>
                                </AvatarFallback>
                            </Avatar>
                            <View style={styles.posterText}>
                                <Text style={styles.posterName} numberOfLines={1}>{item.company}</Text>
                                <Text style={styles.jobTitleText} numberOfLines={1}>{item.title}</Text>
                            </View>
                        </View>

                        <View style={styles.detailRow}>
                            <Ionicons name="location" size={16} color="#64748B" />
                            <Text style={styles.detailText} numberOfLines={1}>{item.location}</Text>
                        </View>

                        <View style={styles.detailRow}>
                            <Ionicons name="cash-outline" size={16} color="#16A34A" />
                            <Text style={styles.salaryText} numberOfLines={1}>{item.salary}</Text>
                        </View>

                        <View style={styles.tagRow}>
                            {!!typeLabel && (
                                <Badge className="border-transparent bg-[#E8F0FB] px-3 py-1.5">
                                    <UiText className="text-xs font-semibold text-[#1E4FC4]">{typeLabel}</UiText>
                                </Badge>
                            )}
                            {!!item.category && (
                                <Badge className="border-transparent bg-[#FDE8F0] px-3 py-1.5">
                                    <UiText className="text-xs font-semibold text-[#BE185D]" numberOfLines={1}>
                                        {item.category}
                                    </UiText>
                                </Badge>
                            )}
                        </View>
                    </View>

                    {/* Right: save button above the job image */}
                    <View style={styles.cardRight}>
                        <TouchableOpacity
                            style={styles.bookmarkBtn}
                            onPress={() => handleSaveJob(item)}
                            activeOpacity={0.7}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                            <Ionicons
                                name={saved ? 'bookmark' : 'bookmark-outline'}
                                size={24}
                                color={saved ? '#1972ca' : '#334155'}
                            />
                        </TouchableOpacity>

                        {item.imageUrl ? (
                            <Image source={{ uri: item.imageUrl }} style={styles.jobImage} />
                        ) : (
                            <View style={[styles.jobImage, styles.jobImagePlaceholder]}>
                                <Ionicons name="image-outline" size={28} color="#9BA4B1" />
                            </View>
                        )}
                    </View>
                </View>

                <TouchableOpacity
                    style={styles.apprenticeOption}
                    onPress={() => {
                        if (user?.id && item.employerId && user.id === item.employerId) {
                            Alert.alert('Action Not Allowed', 'You cannot apply for a job that you posted.');
                            return;
                        }
                        setApplyingJob(item);
                        setDefaultAppType('apprentice');
                        setShowApplyModal(true);
                    }}
                >
                    <Ionicons name="school-outline" size={16} color="#1972ca" />
                    <Text style={styles.apprenticeText}>Apply as Apprentice</Text>
                </TouchableOpacity>
            </TouchableOpacity>
        );
    };

    return (
        <View style={styles.container}>
            <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
                <View style={styles.headerTop}>
                    <View style={styles.logoRow}>
                        <Image
                            source={require('../../../assets/icon-mark.png')}
                            style={styles.iconCropImage}
                            resizeMode="contain"
                        />
                        <View style={styles.textCrop}>
                            <Image
                                source={require('../../../assets/logo-removebg-preview.png')}
                                style={styles.textCropImage}
                            />
                        </View>
                    </View>
                    <View style={styles.headerActions}>
                        {isAuthenticated && (
                            <TouchableOpacity style={styles.iconButton} onPress={() => navigation.navigate('Notifications')}>
                                <NotificationBellIcon color="#1972ca" size={30} />
                            </TouchableOpacity>
                        )}
                        {isAuthenticated ? (
                            <TouchableOpacity style={styles.avatar} onPress={() => navigation.navigate('Profile')}>
                                {profile?.profile_image_url ? (
                                    <Image source={{ uri: profile.profile_image_url }} style={styles.avatarImage} />
                                ) : (
                                    <View style={styles.avatarInner}>
                                        <Text style={styles.avatarChar}>{avatarInitials}</Text>
                                    </View>
                                )}
                            </TouchableOpacity>
                        ) : (
                            <TouchableOpacity style={styles.loginButton} onPress={() => navigation.navigate('Login')}>
                                <Text style={styles.loginButtonText}>Login</Text>
                            </TouchableOpacity>
                        )}
                    </View>
                </View>

                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={styles.availableJobsLabel}>Available Jobs</Text>
                    <TouchableOpacity
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 }}
                        onPress={() => navigation.navigate('ServiceProviders')}
                    >
                        <Ionicons name="people-outline" size={14} color="#FFFFFF" />
                        <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>Find Providers</Text>
                    </TouchableOpacity>
                </View>

                <View style={styles.searchRow}>
                    <View style={styles.searchInputWrapper}>
                        <Ionicons name="search-outline" size={20} color="#9BA4B1" />
                        <TextInput
                            style={[styles.input, { flex: 1, marginLeft: 10 }]}
                            placeholder="Search jobs..."
                            placeholderTextColor="#9BA4B1"
                            value={searchQuery}
                            onChangeText={setSearchQuery}
                        />
                    </View>
                    <TouchableOpacity 
                        style={[styles.filterBtn, (selectedLocation || customLocation) ? styles.filterBtnActive : null]} 
                        onPress={() => setShowFilterDropdown(!showFilterDropdown)}
                    >
                        <Ionicons name="options-outline" size={24} color="#FFFFFF" />
                    </TouchableOpacity>
                </View>

                {/* Inline Filter Dropdown */}
                {showFilterDropdown && (
                    <Animated.View entering={FadeInUp} exiting={FadeOutUp} style={styles.filterDropdown}>
                        <View style={styles.filterRow}>
                             <Text style={styles.filterDropdownTitle}>Filter by Location</Text>
                             <TouchableOpacity onPress={() => setShowFilterDropdown(false)}>
                                 <Ionicons name="close" size={20} color="#9BA4B1" />
                             </TouchableOpacity>
                        </View>

                        {/* Location preset chips */}
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.locationScroll}>
                            <TouchableOpacity
                                style={[styles.locationChip, (selectedLocation === '' && !customLocation) && styles.locationChipActive]}
                                onPress={() => { setSelectedLocation(''); setCustomLocation(''); setShowFilterDropdown(false); }}
                            >
                                <Text style={[styles.locationChipText, (selectedLocation === '' && !customLocation) && styles.locationChipTextActive]}>All</Text>
                            </TouchableOpacity>
                            {BAMENDA_LOCATIONS.map(loc => (
                                <TouchableOpacity
                                    key={loc}
                                    style={[styles.locationChip, selectedLocation === loc && styles.locationChipActive]}
                                    onPress={() => { setSelectedLocation(loc); setCustomLocation(''); setShowFilterDropdown(false); }}
                                >
                                    <Text style={[styles.locationChipText, selectedLocation === loc && styles.locationChipTextActive]}>{loc}</Text>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>

                        {/* Custom Location Search Input */}
                        <View style={styles.customLocSearch}>
                            <Ionicons name="location-outline" size={18} color="#1972ca" style={{ marginRight: 8 }} />
                            <TextInput
                                style={styles.customLocSearchInput}
                                placeholder="Type a specific neighborhood..."
                                value={customLocation}
                                onChangeText={(text) => {
                                    setCustomLocation(text);
                                    if (text) setSelectedLocation(''); // Clear preset if typing custom
                                }}
                                placeholderTextColor="#9BA4B1"
                            />
                            {customLocation.length > 0 && (
                                <TouchableOpacity onPress={() => setShowFilterDropdown(false)}>
                                    <Ionicons name="checkmark-circle" size={24} color="#10B981" />
                                </TouchableOpacity>
                            )}
                        </View>
                    </Animated.View>
                )}
            </View>

            <FlatList
                data={filteredJobs}
                renderItem={renderJobItem}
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
                    <>
                        {!isAuthenticated && renderTipsSection()}
                        <View style={{ height: 10 }} />
                    </>
                }
                ListEmptyComponent={
                    <View style={styles.empty}>
                        <Ionicons 
                            name={"search-outline"} 
                            size={60} 
                            color="#CCC" 
                        />
                        <Text style={styles.emptyTitle}>
                            {"No jobs found"}
                        </Text>
                    </View>
                }
            />

            {user?.role === 'employer' && (user?.is_verified || user?.verification_status === 'approved') && (
                <TouchableOpacity
                    style={styles.fab}
                    onPress={handleFabPress}
                    activeOpacity={0.8}
                >
                    <Ionicons name="add" size={30} color="#FFFFFF" />
                </TouchableOpacity>
            )}

            {/* Toast Notification */}
            <Animated.View pointerEvents="none" style={[styles.toastContainer, toastStyle]}>
                <View style={styles.toastContent}>
                    <View style={styles.toastCheck}>
                        <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                    </View>
                    <Text style={styles.toastText}>{toastMessage}</Text>
                </View>
            </Animated.View>

            {applyingJob && (
                <ApplyModal
                    visible={showApplyModal}
                    onClose={() => setShowApplyModal(false)}
                    initialApplicationType={defaultAppType}
                    onApply={async (data) => {
                        try {
                            await jobService.applyToJob(applyingJob.id, data);
                            showToast("Application sent successfully!");
                            // pick up the notification the backend records for it
                            setTimeout(refreshUnread, 1500);
                        } catch (error: any) {
                            Alert.alert("Error", error || "Failed to apply.");
                        }
                    }}
                    jobTitle={applyingJob.title}
                />
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F9FAFB' },
    safeArea: { backgroundColor: '#FFFFFF' },
    header: { paddingHorizontal: 20, paddingBottom: 15, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#F3F4F6' },
    headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10 },
    logoRow: { flexDirection: 'row', alignItems: 'center' },
    iconCropImage: { width: 36, height: 32, marginRight: 3, tintColor: '#1972ca', transform: [{ translateX: -5 }, { translateY: -1 }] },
    logoText: { fontSize: 24, fontWeight: 'bold', color: '#1972ca' },
    logoImage: { width: 202, height: 32, tintColor: '#1972ca' },
    // logo-removebg-preview.png (480x76) has a large transparent margin around
    // the actual "wakajob" glyphs (opaque bbox roughly x[133,367] y[10,63]) -
    // crop tightly to that region so no blank padding sits between the icon
    // and the visible text.
    textCrop: { width: 106, height: 26, overflow: 'hidden' },
    textCropImage: { width: 212, height: 33, left: -57, top: -3, tintColor: '#1972ca' },
    pinkDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: '#E91E63', marginTop: 6, marginLeft: 2 },
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: 15 },
    iconButton: { position: 'relative' },
    notifDot: { position: 'absolute', top: 0, right: 0, width: 8, height: 8, borderRadius: 4, backgroundColor: '#FF4D4F', borderWidth: 2, borderColor: '#FFFFFF' },
    avatar: { width: 48, height: 48, borderRadius: 24, overflow: 'hidden', backgroundColor: '#F3F4F6' },
    avatarImage: { width: '100%', height: '100%' },
    avatarInner: { width: '100%', height: '100%', backgroundColor: '#1972ca', justifyContent: 'center', alignItems: 'center' },
    avatarChar: { color: '#FFFFFF', fontWeight: '600', fontSize: 19 },
    loginButton: { height: 40, paddingHorizontal: 18, borderRadius: 20, backgroundColor: '#1972ca', justifyContent: 'center', alignItems: 'center' },
    loginButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
    availableJobsLabel: { fontSize: 13, fontWeight: '600', color: '#374151', marginTop: 12 },
    searchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
    searchInputWrapper: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: '#F3F4F6', borderRadius: 12, paddingHorizontal: 15, height: 48 },
    input: { fontSize: 15, color: '#1F2937' },
    filterBtn: { width: 48, height: 48, backgroundColor: '#1972ca', borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
    filterBtnActive: { backgroundColor: '#E91E63' },
    filterDropdown: {
        backgroundColor: '#FFFFFF',
        marginTop: 15,
        borderRadius: 15,
        padding: 15,
        borderWidth: 1,
        borderColor: '#F1F5F9',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 5,
        elevation: 2,
    },
    filterDropdownTitle: {
        fontSize: 14,
        fontWeight: '700',
        color: '#1F2937',
        marginBottom: 12,
    },
    locationScroll: {
        marginBottom: 5,
    },
    locationChip: {
        paddingHorizontal: 16,
        paddingVertical: 8,
        backgroundColor: '#F3F4F6',
        borderRadius: 20,
        marginRight: 10,
        height: 36,
    },
    locationChipActive: {
        backgroundColor: '#1972ca',
    },
    locationChipText: {
        fontSize: 13,
        color: '#6B7280',
        fontWeight: '600',
    },
    locationChipTextActive: {
        color: '#FFFFFF',
    },
    filterRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 12,
    },
    customLocSearch: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F8FAFC',
        borderRadius: 15,
        borderWidth: 1.5,
        borderColor: '#E2E8F0',
        paddingHorizontal: 12,
        height: 52,
        marginTop: 10,
    },
    customLocSearchInput: {
        flex: 1,
        fontSize: 14,
        color: '#1E293B',
        fontWeight: '500',
    },
    listContent: { paddingHorizontal: 20, paddingBottom: 100 },
    tipsSection: { marginTop: 14 },
    tipsSectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
    tipsSectionTitle: { fontSize: 16, fontWeight: '700', color: '#111827' },
    tipsSeeAll: { fontSize: 13, fontWeight: '600', color: '#1972ca' },
    tipCard: {
        borderRadius: 20,
        padding: 20,
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        overflow: 'hidden',
    },
    tipCardTextWrap: { flex: 1, paddingRight: 10 },
    tipCardTitle: { fontSize: 17, fontWeight: '700', color: '#FFFFFF', marginBottom: 6 },
    tipCardDesc: { fontSize: 13, color: 'rgba(255,255,255,0.85)', lineHeight: 19, marginBottom: 14 },
    tipReadMoreBtn: {
        alignSelf: 'flex-start',
        backgroundColor: '#FBBF24',
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 10,
    },
    tipReadMoreText: { fontSize: 12, fontWeight: '700', color: '#78350F' },
    tipCardIconWrap: { justifyContent: 'center', alignItems: 'center' },
    tipDotsRow: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 12 },
    tipDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#D1D5DB' },
    tipDotActive: { width: 16, backgroundColor: '#1972ca' },
    headerWelcome: { marginTop: 10, marginBottom: 5 },
    welcomeSub: { fontSize: 14, color: '#1972ca', fontWeight: '600', marginBottom: 4 },
    welcomeTitle: { fontSize: 22, fontWeight: 'bold', color: '#111827', marginBottom: 2 },
    welcomeDesc: { fontSize: 13, color: '#6B7280' },
    welcomeHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    quickActions: { flexDirection: 'row', gap: 8 },
    actionBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1972ca', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, gap: 4 },
    actionBtnOutline: { backgroundColor: '#F0F7FF', borderWidth: 1, borderColor: '#1972ca' },
    actionBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: 'bold' },
    actionBtnTextOutline: { color: '#1972ca' },
    jobCard: {
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        marginBottom: 14,
        padding: 14,
        borderWidth: 1,
        borderColor: '#E8EDF3',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 8,
        elevation: 3,
    },
    cardRow: {
        flexDirection: 'row',
        gap: 12,
    },
    cardLeft: {
        flex: 1,
    },
    posterRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    posterAvatar: {
        width: 46,
        height: 46,
        borderRadius: 23,
        backgroundColor: '#F1F5F9',
    },
    posterAvatarFallback: {
        backgroundColor: '#E8F0FB',
        justifyContent: 'center',
        alignItems: 'center',
    },
    posterInitial: {
        fontSize: 20,
        fontWeight: '800',
        color: '#1972ca',
    },
    posterText: {
        flex: 1,
    },
    posterName: {
        fontSize: 16,
        fontWeight: '800',
        color: '#111827',
    },
    jobTitleText: {
        fontSize: 13,
        color: '#64748B',
        marginTop: 1,
    },
    detailRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 9,
    },
    detailText: {
        flex: 1,
        fontSize: 13,
        color: '#475569',
    },
    salaryText: {
        flex: 1,
        fontSize: 14,
        fontWeight: '700',
        color: '#16A34A',
    },
    tagRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginTop: 11,
    },
    tag: {
        paddingHorizontal: 12,
        paddingVertical: 5,
        borderRadius: 14,
    },
    tagText: {
        fontSize: 12,
        fontWeight: '600',
    },
    tagType: {
        backgroundColor: '#E8F0FB',
    },
    tagTypeText: {
        color: '#1E4FC4',
    },
    tagCategory: {
        backgroundColor: '#FDE8F0',
    },
    tagCategoryText: {
        color: '#BE185D',
    },
    cardRight: {
        width: 104,
        alignItems: 'flex-end',
    },
    bookmarkBtn: {
        marginBottom: 8,
    },
    jobImage: {
        width: 104,
        height: 96,
        borderRadius: 12,
        resizeMode: 'cover',
    },
    jobImagePlaceholder: {
        backgroundColor: '#F1F5F9',
        justifyContent: 'center',
        alignItems: 'center',
    },
    apprenticeOption: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingTop: 12,
    },
    apprenticeText: {
        fontSize: 13,
        fontWeight: '600',
        color: '#1972ca',
    },
    modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
    modalContent: { flex: 1, backgroundColor: '#FFFFFF', marginTop: 50, borderTopLeftRadius: 25, borderTopRightRadius: 25 },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: '#F0F0F0' },
    closeBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#F5F5F5', justifyContent: 'center', alignItems: 'center' },
    modalTitle: { fontSize: 18, fontWeight: 'bold', color: '#333' },
    modalBody: { flex: 1, padding: 20 },
    modalHeaderInfo: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
    modalIcon: { width: 60, height: 60, borderRadius: 15, justifyContent: 'center', alignItems: 'center', marginRight: 15 },
    modalIconText: { fontSize: 24, fontWeight: 'bold', color: '#FFF' },
    modalJobTitle: { fontSize: 20, fontWeight: 'bold', color: '#333' },
    modalCompany: { fontSize: 14, color: '#666' },
    modalSpecBox: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 15, backgroundColor: '#F8F9FA', borderRadius: 15, marginBottom: 20 },
    modalSpecText: { fontSize: 13, color: '#333' },
    sectionTitle: { fontSize: 16, fontWeight: 'bold', color: '#333', marginTop: 15, marginBottom: 10 },
    sectionContent: { fontSize: 14, color: '#666', lineHeight: 22 },
    modalFooter: { padding: 20, borderTopWidth: 1, borderTopColor: '#F0F0F0' },
    modalApplyBtn: { backgroundColor: '#1972ca', height: 50, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
    modalApplyBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: 'bold' },
    toastContainer: {
        position: 'absolute',
        bottom: 120,
        left: 20,
        right: 20,
        zIndex: 9999,
        alignItems: 'center',
    },
    toastContent: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#111827',
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderRadius: 20,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.2,
        shadowRadius: 10,
        elevation: 8,
        gap: 12,
    },
    toastCheck: {
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: '#1972ca',
        justifyContent: 'center',
        alignItems: 'center',
    },
    toastText: {
        color: '#FFFFFF',
        fontSize: 14,
        fontWeight: '600',
    },
    fab: {
        position: 'absolute',
        bottom: 130,
        right: 20,
        width: 60,
        height: 60,
        borderRadius: 30,
        backgroundColor: '#1972ca',
        justifyContent: 'center',
        alignItems: 'center',
        elevation: 10,
        shadowColor: '#1972ca',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 10,
    },
    empty: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 50,
    },
    emptyTitle: {
        fontSize: 16,
        color: '#9BA4B1',
        fontWeight: '600',
        marginTop: 15,
    },
});

export default DashboardScreen;