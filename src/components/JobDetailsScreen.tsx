import React, { useState, useEffect } from 'react';
import {
    StyleSheet,
    View,
    Text,
    TouchableOpacity,
    ScrollView,
    Modal,
    Dimensions,
    Image,
    ActivityIndicator,
    Alert,
    Linking,
    Platform,
    Pressable,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useRoute, useNavigation } from '@react-navigation/native';
import jobService from '../services/jobService';
import authService from '../services/authService';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import ApplyModal from './ApplyModal';
import { SHEET_RADIUS, SHEET_MAX_HEIGHT, sheetHandle } from '../theme/popup';
import { Button } from '@/components/ui/button';
import { Text as UiText } from '@/components/ui/text';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const JobDetailsScreen: React.FC = () => {
    const route = useRoute<any>();
    const navigation = useNavigation<any>();
    const insets = useSafeAreaInsets();
    const { user, isAuthenticated } = useAuth();
    const { refreshUnread } = useNotifications();
    const { job, isSaved: initialIsSaved, alreadyApplied } = route.params || {};

    const [isSaved, setIsSaved] = useState(initialIsSaved || false);
    const [isApplying, setIsApplying] = useState(false);
    const [showApplyModal, setShowApplyModal] = useState(false);
    const [currentUserId, setCurrentUserId] = useState<string | null>(null);
    const [isJobPoster, setIsJobPoster] = useState(false);
    const [parsedData, setParsedData] = useState<{
        description: string;
        contactMethod: string;
        perks: string[];
        requirements: string[];
    }>({ description: '', contactMethod: '', perks: [], requirements: [] });

    // Auto open apply modal if redirected back after auth creation
    useEffect(() => {
        if (route.params?.autoOpenApply && isAuthenticated) {
            // Clear parameter so it doesn't pop up again
            navigation.setParams({ autoOpenApply: undefined });
            setShowApplyModal(true);
        }
    }, [route.params?.autoOpenApply, isAuthenticated]);

    useEffect(() => {
        const getUserId = async () => {
            try {
                const user = await authService.getUser();
                if (user && user.id) {
                    setCurrentUserId(user.id);
                    // Check if current user is the job poster
                    if (job?.employer_id === user.id) {
                        setIsJobPoster(true);
                    }
                }
            } catch (error) {
                console.error('Error fetching user:', error);
            }
        };
        getUserId();
    }, [job?.employer_id]);

    useEffect(() => {
        if (job) {
            // Parse description and perks
            const descParts = job.description?.split('--- Additional Details ---') || [job.description];
            const cleanDesc = descParts[0]?.trim();
            
            let perks: string[] = [];
            let contactMethod = '';
            
            if (descParts.length > 1) {
                const details = descParts[1];
                const perksMatch = details.match(/Perks: (.*)/);
                if (perksMatch) {
                    perks = perksMatch[1].split(',').map((p: string) => p.trim()).filter((p: string) => p && p !== 'None');
                }
                const contactMatch = details.match(/Contact Method: (.*)/);
                if (contactMatch) {
                    contactMethod = contactMatch[1].split('\n')[0].trim();
                }
            }

            // Parse requirements
            const reqs = job.qualifications?.split(',').map((r: string) => r.trim()).filter((r: string) => r) || [];

            setParsedData({
                description: cleanDesc,
                contactMethod,
                perks,
                requirements: reqs
            });
        }
    }, [job]);

    if (!job) return null;

    const handleSave = async () => {
        if (!isAuthenticated) {
            Alert.alert(
                "Authentication Required",
                "Please sign up or log in to save jobs.",
                [
                    { text: "Cancel", style: "cancel" },
                    { text: "Sign Up", onPress: () => navigation.navigate('Signup', { redirectJob: job }) },
                    { text: "Log In", onPress: () => navigation.navigate('Login', { redirectJob: job }) }
                ]
            );
            return;
        }
        const wasSaved = isSaved;
        try {
            setIsSaved(!wasSaved); // Optimistic UI
            if (wasSaved) {
                await jobService.unsaveJob(job.id, user?.id);
            } else {
                await jobService.saveJob(job, user?.id);
            }
        } catch (error) {
            setIsSaved(wasSaved);
            Alert.alert("Error", "Failed to update saved jobs.");
        }
    };

    const handleApplyPress = () => {
        if (!isAuthenticated) {
            Alert.alert(
                "Authentication Required",
                "Please sign up or log in to apply for jobs.",
                [
                    { text: "Cancel", style: "cancel" },
                    { 
                        text: "Sign Up", 
                        onPress: () => navigation.navigate('Signup', { redirectJob: job }) 
                    },
                    { 
                        text: "Log In", 
                        onPress: () => navigation.navigate('Login', { redirectJob: job }) 
                    }
                ]
            );
            return;
        }
        if (user?.id === job.employer_id) {
            Alert.alert("Action Not Allowed", "You cannot apply for a job that you posted.");
            return;
        }
        if (alreadyApplied) {
            return;
        }
        setShowApplyModal(true);
    };

    const handleApply = async (data: { application_type: 'professional' | 'apprentice' }) => {
        try {
            setIsApplying(true);
            await jobService.applyToJob(job.id, data);
            Alert.alert("Success", "Application sent successfully!");
            // The backend records a notification for the application; pick it up
            // so the bell count updates without waiting for the next refresh.
            setTimeout(refreshUnread, 1500);
        } catch (error: any) {
            Alert.alert("Error", error || "Failed to apply for the job.");
        } finally {
            setIsApplying(false);
        }
    };

    const imageUri = job.imageUrl || job.image_url;
    const jobTitle = job.title || job.position_vacant || 'Job';
    const typeLabel = String(job.type || job.job_type || '')
        .split('-')
        .map((w: string) => w.charAt(0).toUpperCase() + w.slice(1))
        .join('-');

    const openDirections = () => {
        const q = encodeURIComponent(job.location || '');
        if (!q) return;
        const url = Platform.select({
            ios: `http://maps.apple.com/?q=${q}`,
            default: `geo:0,0?q=${q}`,
        }) as string;
        Linking.openURL(url).catch(() =>
            Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${q}`).catch(() =>
                Alert.alert('Error', 'Could not open maps.')
            )
        );
    };

    const ownerActions = (
        <View style={styles.ownerActionsRow}>
            <TouchableOpacity
                style={styles.editJobButton}
                activeOpacity={0.8}
                onPress={() => navigation.navigate('CreateJob', { jobToEdit: job })}
            >
                <Ionicons name="create-outline" size={16} color="#1972ca" />
                <Text style={styles.editJobButtonText}>Edit Job</Text>
            </TouchableOpacity>
            <TouchableOpacity
                style={styles.applicantsButton}
                activeOpacity={0.8}
                onPress={() => navigation.navigate('JobApplicants', { jobId: job.id, jobTitle })}
            >
                <Ionicons name="people-outline" size={16} color="#FFFFFF" />
                <Text style={styles.applicantsButtonText}>Applicants</Text>
            </TouchableOpacity>
        </View>
    );

    return (
        <View style={styles.root}>
            <StatusBar style="light" />

            {/* Tap anywhere above the sheet to dismiss */}
            <Pressable style={StyleSheet.absoluteFill} onPress={() => navigation.goBack()} />

            <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
                <View style={styles.handle} />

                <View style={styles.topBar}>
                    <TouchableOpacity style={styles.roundBtn} onPress={() => navigation.goBack()} activeOpacity={0.7}>
                        <Ionicons name="close" size={22} color="#334155" />
                    </TouchableOpacity>
                </View>

                <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.scrollContent}
                    bounces={false}
                >
                    {imageUri ? (
                        <Image source={{ uri: imageUri }} style={styles.heroImage} />
                    ) : (
                        <View style={[styles.heroImage, styles.heroPlaceholder]}>
                            <Ionicons name="briefcase-outline" size={44} color="#9BA4B1" />
                        </View>
                    )}

                    <View style={styles.titleRow}>
                        <View style={styles.titleCol}>
                            <Text style={styles.title}>{jobTitle}</Text>
                            <Text style={styles.company}>{job.company}</Text>
                        </View>
                        <TouchableOpacity
                            style={styles.saveBtn}
                            onPress={handleSave}
                            activeOpacity={0.7}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                            <Ionicons
                                name={isSaved ? 'bookmark' : 'bookmark-outline'}
                                size={28}
                                color="#16A34A"
                            />
                        </TouchableOpacity>
                    </View>

                    <View style={styles.verifiedChip}>
                        <Ionicons name="shield-checkmark" size={14} color="#16A34A" />
                        <Text style={styles.verifiedText}>Verified Employer</Text>
                    </View>

                    {isJobPoster && ownerActions}

                    <View style={styles.tilesRow}>
                        <View style={styles.tile}>
                            <View style={[styles.tileIcon, { backgroundColor: '#16A34A' }]}>
                                <Ionicons name="cash-outline" size={20} color="#FFFFFF" />
                            </View>
                            <Text style={styles.tileValue} numberOfLines={2}>{job.salary || 'Negotiable'}</Text>
                        </View>
                        <View style={styles.tile}>
                            <View style={[styles.tileIcon, { backgroundColor: '#1E4FC4' }]}>
                                <Ionicons name="grid-outline" size={20} color="#FFFFFF" />
                            </View>
                            <Text style={styles.tileValue} numberOfLines={2}>{job.category || 'General'}</Text>
                        </View>
                        <View style={styles.tile}>
                            <View style={[styles.tileIcon, { backgroundColor: '#16A34A' }]}>
                                <Ionicons name="time-outline" size={20} color="#FFFFFF" />
                            </View>
                            <Text style={styles.tileValue} numberOfLines={2}>{typeLabel || 'Full-time'}</Text>
                        </View>
                    </View>

                    {!!parsedData.description && (
                        <View style={styles.section}>
                            <Text style={styles.sectionTitle}>About this job</Text>
                            <Text style={styles.bodyText}>{parsedData.description}</Text>
                        </View>
                    )}

                    {parsedData.requirements.length > 0 && (
                        <View style={styles.section}>
                            <Text style={styles.sectionTitle}>Requirements</Text>
                            {parsedData.requirements.map((r, i) => (
                                <View key={i} style={styles.bulletRow}>
                                    <Text style={styles.bullet}>{'•'}</Text>
                                    <Text style={styles.bodyText}>{r}</Text>
                                </View>
                            ))}
                        </View>
                    )}

                    {parsedData.perks.length > 0 && (
                        <View style={styles.section}>
                            <Text style={styles.sectionTitle}>Perks</Text>
                            {parsedData.perks.map((r, i) => (
                                <View key={i} style={styles.bulletRow}>
                                    <Text style={styles.bullet}>{'•'}</Text>
                                    <Text style={styles.bodyText}>{r}</Text>
                                </View>
                            ))}
                        </View>
                    )}

                    <View style={styles.locationCard}>
                        <Ionicons name="location" size={28} color="#64748B" />
                        <Text style={styles.locationText} numberOfLines={3}>{job.location}</Text>
                        <TouchableOpacity style={styles.directionsBtn} onPress={openDirections} activeOpacity={0.85}>
                            <Text style={styles.directionsText}>Directions</Text>
                        </TouchableOpacity>
                    </View>

                </ScrollView>

                {/* Not shown to the job's own poster, who has Edit Job / Applicants above */}
                {!isJobPoster && (
                    <Button
                        size="lg"
                        className={`mt-2 h-[54px] rounded-xl ${alreadyApplied ? 'bg-slate-400' : ''}`}
                        onPress={handleApplyPress}
                        disabled={isApplying || alreadyApplied}
                    >
                        {isApplying && !alreadyApplied ? (
                            <ActivityIndicator color="#FFF" />
                        ) : (
                            <UiText className="text-[17px] font-extrabold">
                                {alreadyApplied ? 'Already Applied' : 'Apply Now!'}
                            </UiText>
                        )}
                    </Button>
                )}
            </View>

            {!alreadyApplied && (
                <ApplyModal
                    visible={showApplyModal}
                    onClose={() => setShowApplyModal(false)}
                    onApply={handleApply}
                    jobTitle={jobTitle}
                />
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    root: {
        flex: 1,
        justifyContent: 'flex-end',
        backgroundColor: 'transparent',
    },
    sheet: {
        backgroundColor: '#FFFFFF',
        borderTopLeftRadius: SHEET_RADIUS,
        borderTopRightRadius: SHEET_RADIUS,
        maxHeight: SHEET_MAX_HEIGHT,
        paddingHorizontal: 16,
        paddingTop: 8,
        overflow: 'hidden',
    },
    handle: {
        ...sheetHandle,
        marginBottom: 6,
    },
    topBar: {
        flexDirection: 'row',
        justifyContent: 'flex-end',
        gap: 10,
        marginBottom: 8,
    },
    roundBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: '#F1F5F9',
        justifyContent: 'center',
        alignItems: 'center',
    },
    scrollContent: {
        paddingBottom: 12,
    },
    titleRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: 12,
    },
    titleCol: {
        flex: 1,
    },
    saveBtn: {
        paddingTop: 2,
    },
    heroImage: {
        width: '100%',
        height: 170,
        borderRadius: 12,
        resizeMode: 'cover',
        marginBottom: 12,
    },
    heroPlaceholder: {
        backgroundColor: '#F1F5F9',
        justifyContent: 'center',
        alignItems: 'center',
    },
    title: {
        fontSize: 26,
        fontWeight: '800',
        color: '#111827',
    },
    company: {
        fontSize: 18,
        fontWeight: '700',
        color: '#94A3B8',
        marginTop: 2,
    },
    verifiedChip: {
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: '#E8F2FB',
        borderRadius: 14,
        paddingHorizontal: 10,
        paddingVertical: 5,
        marginTop: 8,
    },
    verifiedText: {
        fontSize: 12,
        fontWeight: '600',
        color: '#1E4FC4',
    },
    ownerActionsRow: {
        flexDirection: 'row',
        gap: 10,
        marginTop: 12,
    },
    editJobButton: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        height: 40,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: '#1972ca',
        backgroundColor: '#F0F7FF',
    },
    editJobButtonText: {
        color: '#1972ca',
        fontWeight: '700',
        fontSize: 14,
    },
    applicantsButton: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        height: 40,
        borderRadius: 10,
        backgroundColor: '#1972ca',
    },
    applicantsButtonText: {
        color: '#FFFFFF',
        fontWeight: '700',
        fontSize: 14,
    },
    tilesRow: {
        flexDirection: 'row',
        gap: 10,
        marginTop: 14,
    },
    tile: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'flex-start',
        backgroundColor: '#E8F2FB',
        borderRadius: 14,
        paddingVertical: 12,
        paddingHorizontal: 6,
        gap: 8,
    },
    tileIcon: {
        width: 36,
        height: 36,
        borderRadius: 18,
        justifyContent: 'center',
        alignItems: 'center',
    },
    tileValue: {
        fontSize: 14,
        fontWeight: '800',
        color: '#1E4FC4',
        textAlign: 'center',
    },
    section: {
        marginTop: 16,
    },
    sectionTitle: {
        fontSize: 15,
        fontWeight: '800',
        color: '#111827',
        marginBottom: 6,
    },
    bodyText: {
        flexShrink: 1,
        fontSize: 14,
        lineHeight: 21,
        color: '#334155',
    },
    bulletRow: {
        flexDirection: 'row',
        gap: 8,
        marginBottom: 2,
    },
    bullet: {
        fontSize: 14,
        lineHeight: 21,
        color: '#1E4FC4',
    },
    locationCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: '#E8F2FB',
        borderRadius: 14,
        padding: 12,
        marginTop: 16,
    },
    locationText: {
        flex: 1,
        fontSize: 14,
        fontWeight: '700',
        color: '#475569',
    },
    directionsBtn: {
        backgroundColor: '#1E4FC4',
        borderRadius: 20,
        paddingHorizontal: 18,
        paddingVertical: 12,
    },
    directionsText: {
        color: '#FFFFFF',
        fontSize: 14,
        fontWeight: '700',
    },
    applyButton: {
        height: 54,
        borderRadius: 12,
        backgroundColor: '#1972ca',
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: 8,
    },
    applyButtonDisabled: {
        backgroundColor: '#94A3B8',
    },
    applyButtonText: {
        color: '#FFFFFF',
        fontSize: 17,
        fontWeight: '800',
    },
});

export default JobDetailsScreen;
