import React, { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    Linking,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MapView, { Marker } from 'react-native-maps';
import Header from '../../components/Header';
import { useAuth } from '../../context/AuthContext';
import { buildConversationId } from '../../services/chatService';
import providerService, { ServiceProvider } from '../../services/providerService';

const ProviderProfileScreen: React.FC = () => {
    const navigation = useNavigation<any>();
    const route = useRoute<any>();
    const insets = useSafeAreaInsets();
    const { user, isAuthenticated } = useAuth();

    const initialProvider: ServiceProvider | undefined = route.params?.provider;
    const providerId: string | undefined = route.params?.providerId || initialProvider?.id;

    const [provider, setProvider] = useState<ServiceProvider | null>(initialProvider || null);
    const [loading, setLoading] = useState(!initialProvider && !!providerId);

    useEffect(() => {
        if (!providerId) return;
        let mounted = true;
        providerService.getProviderById(providerId).then((full) => {
            if (mounted && full) {
                setProvider((prev) => ({ ...(prev || {}), ...full }));
            }
            if (mounted) setLoading(false);
        });
        return () => {
            mounted = false;
        };
    }, [providerId]);

    const handleInAppChat = () => {
        if (!provider) return;
        if (!isAuthenticated || !user?.id) {
            Alert.alert('Sign in required', 'Please sign in to message this service provider.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Sign In', onPress: () => navigation.navigate('Login') },
            ]);
            return;
        }
        providerService.recordContact(provider.id, 'chat');
        const jobId = `provider_${provider.id}`;
        const conversationId = buildConversationId(jobId, user.id, provider.id);
        navigation.navigate('ChatConversation', {
            conversationId,
            jobId,
            jobTitle: provider.trade_title || provider.service_category || 'Service Inquiry',
            otherUserId: provider.id,
            otherUserName: provider.full_name,
            otherUserPhoto: provider.profile_image_url,
        });
    };

    const handleCall = () => {
        if (!provider?.phone_number) {
            Alert.alert('No Phone Number', 'This provider has not listed a phone number.');
            return;
        }
        providerService.recordContact(provider.id, 'call');
        Linking.openURL(`tel:${provider.phone_number}`);
    };

    const handleWhatsApp = () => {
        const raw = provider?.whatsapp_number || provider?.phone_number;
        if (!raw) {
            Alert.alert('No WhatsApp Number', 'This provider has not listed a WhatsApp number.');
            return;
        }
        providerService.recordContact(provider!.id, 'whatsapp');
        const cleaned = raw.replace(/[^\d]/g, '');
        const phone = cleaned.length === 9 ? `237${cleaned}` : cleaned;
        const msg = encodeURIComponent(`Hello ${provider!.full_name}, I found your profile on WakaJob.`);
        Linking.openURL(`https://wa.me/${phone}?text=${msg}`);
    };

    if (loading || !provider) {
        return (
            <View style={styles.container}>
                <Header title="Provider Profile" showBackButton onBackPress={() => navigation.goBack()} showSettings={false} />
                <View style={styles.center}>
                    {loading ? <ActivityIndicator size="large" color="#1972ca" /> : <Text>Provider not found.</Text>}
                </View>
            </View>
        );
    }

    const lat = provider.latitude ?? 5.9631;
    const lng = provider.longitude ?? 10.1591;

    return (
        <View style={styles.container}>
            <Header
                title="Service Provider"
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showSettings={false}
            />

            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                {/* Top Hero Card */}
                <View style={styles.heroCard}>
                    {provider.profile_image_url ? (
                        <Image source={{ uri: provider.profile_image_url }} style={styles.avatar} />
                    ) : (
                        <View style={[styles.avatar, styles.avatarFallback]}>
                            <Text style={styles.avatarInitial}>
                                {(provider.full_name || 'P').charAt(0).toUpperCase()}
                            </Text>
                        </View>
                    )}

                    <View style={styles.nameRow}>
                        <Text style={styles.name}>{provider.full_name}</Text>
                        {provider.is_verified ? (
                            <View style={styles.verifiedBadge}>
                                <Ionicons name="checkmark-circle" size={14} color="#FFFFFF" />
                                <Text style={styles.verifiedText}>Verified</Text>
                            </View>
                        ) : null}
                    </View>

                    <Text style={styles.tradeTitle}>
                        {provider.trade_title || provider.service_category || 'Skilled Tradesperson'}
                    </Text>

                    <View style={styles.statsRow}>
                        <View style={styles.statItem}>
                            <Ionicons name="star" size={15} color="#F59E0B" />
                            <Text style={styles.statText}>
                                {(provider.rating ?? 4.8).toFixed(1)} ({provider.reviews_count ?? 0} reviews)
                            </Text>
                        </View>
                        {provider.years_in_business ? (
                            <View style={styles.statItem}>
                                <Ionicons name="briefcase-outline" size={15} color="#1972ca" />
                                <Text style={styles.statText}>{provider.years_in_business} yrs exp.</Text>
                            </View>
                        ) : null}
                    </View>
                </View>

                {/* Bio */}
                <View style={styles.sectionCard}>
                    <Text style={styles.sectionTitle}>About</Text>
                    <Text style={styles.bioText}>
                        {provider.bio || 'Reliable local service provider available for residential and commercial work.'}
                    </Text>
                </View>

                {/* Skills */}
                {provider.skills && provider.skills.length > 0 ? (
                    <View style={styles.sectionCard}>
                        <Text style={styles.sectionTitle}>Skills</Text>
                        <View style={styles.skillsRow}>
                            {provider.skills.map((skill, idx) => (
                                <View key={idx} style={styles.skillChip}>
                                    <Text style={styles.skillChipText}>{skill}</Text>
                                </View>
                            ))}
                        </View>
                    </View>
                ) : null}

                {/* Work Experience */}
                {provider.work_experiences && provider.work_experiences.length > 0 ? (
                    <View style={styles.sectionCard}>
                        <Text style={styles.sectionTitle}>Work Experience</Text>
                        {provider.work_experiences.map((exp, idx) => (
                            <View key={exp.id || idx} style={styles.expItem}>
                                <Text style={styles.expTitle}>{exp.job_title}</Text>
                                <Text style={styles.expMeta}>
                                    {exp.company_name} • {exp.duration_years}
                                </Text>
                                {exp.comment ? <Text style={styles.expDesc}>{exp.comment}</Text> : null}
                            </View>
                        ))}
                    </View>
                ) : null}

                {/* My Work 3x3 Portfolio Gallery */}
                <View style={styles.sectionCard}>
                    <Text style={styles.sectionTitle}>My Work</Text>
                    {provider.portfolio_images && provider.portfolio_images.length > 0 ? (
                        <View style={styles.portfolioGrid}>
                            {provider.portfolio_images.slice(0, 9).map((uri, idx) => (
                                <Image key={idx} source={{ uri }} style={styles.portfolioImg} />
                            ))}
                        </View>
                    ) : (
                        <Text style={styles.emptyNote}>No portfolio photos uploaded yet.</Text>
                    )}
                </View>

                {/* Service Area Map */}
                <View style={styles.sectionCard}>
                    <Text style={styles.sectionTitle}>Service Area</Text>
                    <Text style={styles.areaSub}>
                        {provider.location || 'Bamenda & surrounding areas'} ({provider.service_radius_km ?? 15}km radius)
                    </Text>
                    <View style={styles.mapWrap}>
                        <MapView
                            style={{ flex: 1 }}
                            initialRegion={{
                                latitude: lat,
                                longitude: lng,
                                latitudeDelta: 0.05,
                                longitudeDelta: 0.05,
                            }}
                            scrollEnabled={false}
                            zoomEnabled={false}
                        >
                            <Marker coordinate={{ latitude: lat, longitude: lng }} title={provider.full_name} />
                        </MapView>
                    </View>
                </View>
            </ScrollView>

            {/* Bottom Contact Bar: Chat, Call, WhatsApp */}
            <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 14) }]}>
                <TouchableOpacity style={styles.chatBtn} onPress={handleInAppChat}>
                    <Ionicons name="chatbubble-ellipses" size={18} color="#FFFFFF" />
                    <Text style={styles.btnText}>Chat</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.callBtn} onPress={handleCall}>
                    <Ionicons name="call" size={18} color="#FFFFFF" />
                    <Text style={styles.btnText}>Call</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.waBtn} onPress={handleWhatsApp}>
                    <Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />
                    <Text style={styles.btnText}>WhatsApp</Text>
                </TouchableOpacity>
            </View>
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#F8FAFC',
    },
    center: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    scrollContent: {
        padding: 16,
        paddingBottom: 100,
    },
    heroCard: {
        backgroundColor: '#FFFFFF',
        borderRadius: 20,
        padding: 20,
        alignItems: 'center',
        marginBottom: 14,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    avatar: {
        width: 84,
        height: 84,
        borderRadius: 42,
        marginBottom: 12,
    },
    avatarFallback: {
        backgroundColor: '#1972ca',
        justifyContent: 'center',
        alignItems: 'center',
    },
    avatarInitial: {
        color: '#FFFFFF',
        fontSize: 30,
        fontWeight: '800',
    },
    nameRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    name: {
        fontSize: 20,
        fontWeight: '800',
        color: '#0F172A',
    },
    verifiedBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#16A34A',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 999,
    },
    verifiedText: {
        color: '#FFFFFF',
        fontSize: 11,
        fontWeight: '700',
    },
    tradeTitle: {
        fontSize: 15,
        fontWeight: '600',
        color: '#1972ca',
        marginTop: 4,
    },
    statsRow: {
        flexDirection: 'row',
        gap: 16,
        marginTop: 10,
    },
    statItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    statText: {
        fontSize: 13,
        color: '#475569',
        fontWeight: '600',
    },
    sectionCard: {
        backgroundColor: '#FFFFFF',
        borderRadius: 18,
        padding: 16,
        marginBottom: 14,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    sectionTitle: {
        fontSize: 15,
        fontWeight: '800',
        color: '#0F172A',
        marginBottom: 8,
    },
    bioText: {
        fontSize: 14,
        color: '#334155',
        lineHeight: 21,
    },
    skillsRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
    },
    skillChip: {
        backgroundColor: '#EFF6FF',
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 999,
    },
    skillChipText: {
        fontSize: 12,
        fontWeight: '600',
        color: '#1972ca',
    },
    expItem: {
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: '#F1F5F9',
    },
    expTitle: {
        fontSize: 14,
        fontWeight: '700',
        color: '#0F172A',
    },
    expMeta: {
        fontSize: 12,
        color: '#64748B',
        marginTop: 2,
    },
    expDesc: {
        fontSize: 13,
        color: '#475569',
        marginTop: 4,
    },
    portfolioGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
    },
    portfolioImg: {
        width: '31%',
        aspectRatio: 1,
        borderRadius: 10,
        backgroundColor: '#E2E8F0',
    },
    emptyNote: {
        fontSize: 13,
        color: '#64748B',
    },
    areaSub: {
        fontSize: 13,
        color: '#475569',
        marginBottom: 10,
    },
    mapWrap: {
        height: 160,
        borderRadius: 14,
        overflow: 'hidden',
    },
    bottomBar: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        backgroundColor: '#FFFFFF',
        borderTopWidth: 1,
        borderTopColor: '#E2E8F0',
        paddingHorizontal: 16,
        paddingTop: 12,
        flexDirection: 'row',
        gap: 10,
    },
    chatBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#1972ca',
        paddingVertical: 13,
        borderRadius: 12,
    },
    callBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#0F172A',
        paddingVertical: 13,
        borderRadius: 12,
    },
    waBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#16A34A',
        paddingVertical: 13,
        borderRadius: 12,
    },
    btnText: {
        color: '#FFFFFF',
        fontSize: 14,
        fontWeight: '700',
    },
});

export default ProviderProfileScreen;
