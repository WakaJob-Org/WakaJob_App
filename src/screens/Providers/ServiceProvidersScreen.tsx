import React, { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Image,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import MapView, { Marker } from 'react-native-maps';
import * as Location from 'expo-location';
import Header from '../../components/Header';
import providerService, { ServiceProvider } from '../../services/providerService';

const TRADE_CATEGORIES = [
    'All',
    'Electrician',
    'Plumber',
    'Carpenter',
    'Tailor',
    'Mason',
    'Painter',
    'Welder',
];

const DEFAULT_REGION = {
    latitude: 5.9631,
    longitude: 10.1591,
    latitudeDelta: 0.08,
    longitudeDelta: 0.08,
};

const ServiceProvidersScreen: React.FC = () => {
    const navigation = useNavigation<any>();

    const [providers, setProviders] = useState<ServiceProvider[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCategory, setSelectedCategory] = useState('All');
    const [verifiedOnly, setVerifiedOnly] = useState(false);
    const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
    const [userCoords, setUserCoords] = useState<{ latitude: number; longitude: number } | null>(null);

    useEffect(() => {
        (async () => {
            try {
                const { status } = await Location.requestForegroundPermissionsAsync();
                if (status === 'granted') {
                    const pos = await Location.getCurrentPositionAsync({});
                    setUserCoords({
                        latitude: pos.coords.latitude,
                        longitude: pos.coords.longitude,
                    });
                }
            } catch {
                // Use default region if location unavailable
            }
        })();
    }, []);

    const fetchProviders = useCallback(async () => {
        try {
            const list = await providerService.getPublicProviders({
                search: searchQuery,
                category: selectedCategory,
                verified_only: verifiedOnly,
                lat: userCoords?.latitude,
                lng: userCoords?.longitude,
                radius_km: 50,
            });
            setProviders(list);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [searchQuery, selectedCategory, verifiedOnly, userCoords]);

    useEffect(() => {
        setLoading(true);
        const timer = setTimeout(() => {
            fetchProviders();
        }, 250);
        return () => clearTimeout(timer);
    }, [fetchProviders]);

    const onRefresh = () => {
        setRefreshing(true);
        fetchProviders();
    };

    const openProvider = (provider: ServiceProvider) => {
        navigation.navigate('ProviderProfile', { provider });
    };

    const renderProviderCard = ({ item }: { item: ServiceProvider }) => (
        <TouchableOpacity style={styles.card} activeOpacity={0.9} onPress={() => openProvider(item)}>
            <View style={styles.cardHeader}>
                {item.profile_image_url ? (
                    <Image source={{ uri: item.profile_image_url }} style={styles.avatar} />
                ) : (
                    <View style={[styles.avatar, styles.avatarFallback]}>
                        <Text style={styles.avatarInitial}>
                            {(item.full_name || 'P').charAt(0).toUpperCase()}
                        </Text>
                    </View>
                )}
                <View style={{ flex: 1, marginLeft: 12 }}>
                    <View style={styles.nameRow}>
                        <Text style={styles.name} numberOfLines={1}>
                            {item.full_name}
                        </Text>
                        {item.is_verified ? (
                            <Ionicons name="checkmark-circle" size={16} color="#1972ca" style={{ marginLeft: 4 }} />
                        ) : null}
                    </View>
                    <Text style={styles.tradeTitle} numberOfLines={1}>
                        {item.trade_title || item.service_category || 'Service Provider'}
                    </Text>
                    <View style={styles.metaRow}>
                        <Ionicons name="star" size={13} color="#F59E0B" />
                        <Text style={styles.ratingText}>
                            {(item.rating ?? 4.8).toFixed(1)} ({item.reviews_count ?? 0})
                        </Text>
                        {item.location ? (
                            <>
                                <Text style={styles.dot}>•</Text>
                                <Ionicons name="location-outline" size={13} color="#64748B" />
                                <Text style={styles.locationText} numberOfLines={1}>
                                    {item.location}
                                    {item.distance_km !== undefined ? ` (${item.distance_km.toFixed(1)}km)` : ''}
                                </Text>
                            </>
                        ) : null}
                    </View>
                </View>
            </View>

            {item.skills && item.skills.length > 0 ? (
                <View style={styles.skillsRow}>
                    {item.skills.slice(0, 4).map((skill, idx) => (
                        <View key={idx} style={styles.skillChip}>
                            <Text style={styles.skillText}>{skill}</Text>
                        </View>
                    ))}
                </View>
            ) : null}

            <View style={styles.cardFooter}>
                <Text style={styles.experienceText}>
                    {item.years_in_business ? `${item.years_in_business} yrs experience` : 'Available for hire'}
                </Text>
                <View style={styles.viewBtn}>
                    <Text style={styles.viewBtnText}>View Profile</Text>
                    <Ionicons name="arrow-forward" size={14} color="#1972ca" />
                </View>
            </View>
        </TouchableOpacity>
    );

    const mapProviders = providers.filter(
        (p) => p.latitude !== undefined && p.longitude !== undefined
    );

    return (
        <View style={styles.container}>
            <Header
                title="Service Providers"
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showSettings={false}
                rightElement={
                    <TouchableOpacity
                        style={styles.modeToggleBtn}
                        onPress={() => setViewMode((m) => (m === 'list' ? 'map' : 'list'))}
                    >
                        <Ionicons
                            name={viewMode === 'list' ? 'map-outline' : 'list-outline'}
                            size={18}
                            color="#FFFFFF"
                        />
                        <Text style={styles.modeToggleText}>{viewMode === 'list' ? 'Map' : 'List'}</Text>
                    </TouchableOpacity>
                }
            />

            {/* Search & Filters */}
            <View style={styles.searchContainer}>
                <View style={styles.searchBox}>
                    <Ionicons name="search-outline" size={18} color="#64748B" />
                    <TextInput
                        style={styles.searchInput}
                        placeholder="Search trades, skills, or location..."
                        placeholderTextColor="#94A3B8"
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                    />
                    {searchQuery.length > 0 && (
                        <TouchableOpacity onPress={() => setSearchQuery('')}>
                            <Ionicons name="close-circle" size={18} color="#94A3B8" />
                        </TouchableOpacity>
                    )}
                </View>

                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.filterScroll}
                >
                    <TouchableOpacity
                        style={[styles.filterPill, verifiedOnly && styles.filterPillVerified]}
                        onPress={() => setVerifiedOnly((v) => !v)}
                    >
                        <Ionicons
                            name="shield-checkmark"
                            size={14}
                            color={verifiedOnly ? '#FFFFFF' : '#1972ca'}
                        />
                        <Text style={[styles.filterText, verifiedOnly && styles.filterTextActive]}>
                            Verified
                        </Text>
                    </TouchableOpacity>

                    {TRADE_CATEGORIES.map((cat) => {
                        const active = selectedCategory === cat;
                        return (
                            <TouchableOpacity
                                key={cat}
                                style={[styles.filterPill, active && styles.filterPillActive]}
                                onPress={() => setSelectedCategory(cat)}
                            >
                                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                                    {cat}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            </View>

            {loading ? (
                <View style={styles.center}>
                    <ActivityIndicator size="large" color="#1972ca" />
                </View>
            ) : viewMode === 'map' ? (
                <View style={{ flex: 1 }}>
                    <MapView
                        style={{ flex: 1 }}
                        initialRegion={{
                            latitude: userCoords?.latitude ?? DEFAULT_REGION.latitude,
                            longitude: userCoords?.longitude ?? DEFAULT_REGION.longitude,
                            latitudeDelta: 0.08,
                            longitudeDelta: 0.08,
                        }}
                        showsUserLocation
                    >
                        {mapProviders.map((provider) => (
                            <Marker
                                key={provider.id}
                                coordinate={{
                                    latitude: provider.latitude!,
                                    longitude: provider.longitude!,
                                }}
                                title={provider.full_name}
                                description={provider.trade_title || provider.service_category}
                                onCalloutPress={() => openProvider(provider)}
                            />
                        ))}
                    </MapView>
                    {mapProviders.length === 0 && (
                        <View style={styles.mapEmptyBanner}>
                            <Text style={styles.mapEmptyText}>
                                No providers with map coordinates in this area yet.
                            </Text>
                        </View>
                    )}
                </View>
            ) : (
                <FlatList
                    data={providers}
                    keyExtractor={(item) => item.id}
                    renderItem={renderProviderCard}
                    contentContainerStyle={styles.listContent}
                    refreshControl={
                        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#1972ca']} />
                    }
                    ListEmptyComponent={
                        <View style={styles.emptyState}>
                            <Ionicons name="people-outline" size={56} color="#CBD5E1" />
                            <Text style={styles.emptyTitle}>No Service Providers Found</Text>
                            <Text style={styles.emptySubtitle}>
                                Try adjusting your trade category, search query, or verified filter.
                            </Text>
                        </View>
                    }
                />
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#F8FAFC',
    },
    modeToggleBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: 'rgba(255,255,255,0.2)',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
    },
    modeToggleText: {
        color: '#FFFFFF',
        fontSize: 12,
        fontWeight: '700',
    },
    searchContainer: {
        backgroundColor: '#FFFFFF',
        paddingTop: 12,
        paddingBottom: 10,
        borderBottomWidth: 1,
        borderBottomColor: '#E2E8F0',
    },
    searchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F1F5F9',
        marginHorizontal: 16,
        borderRadius: 12,
        paddingHorizontal: 12,
        height: 44,
        gap: 8,
    },
    searchInput: {
        flex: 1,
        fontSize: 14,
        color: '#0F172A',
    },
    filterScroll: {
        paddingHorizontal: 16,
        paddingTop: 10,
        gap: 8,
    },
    filterPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 14,
        paddingVertical: 7,
        borderRadius: 999,
        backgroundColor: '#F1F5F9',
    },
    filterPillActive: {
        backgroundColor: '#1972ca',
    },
    filterPillVerified: {
        backgroundColor: '#0F766E',
    },
    filterText: {
        fontSize: 13,
        fontWeight: '600',
        color: '#334155',
    },
    filterTextActive: {
        color: '#FFFFFF',
    },
    center: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    listContent: {
        padding: 16,
    },
    card: {
        backgroundColor: '#FFFFFF',
        borderRadius: 18,
        padding: 16,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    cardHeader: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    avatar: {
        width: 56,
        height: 56,
        borderRadius: 28,
    },
    avatarFallback: {
        backgroundColor: '#1972ca',
        justifyContent: 'center',
        alignItems: 'center',
    },
    avatarInitial: {
        color: '#FFFFFF',
        fontSize: 20,
        fontWeight: '800',
    },
    nameRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    name: {
        fontSize: 16,
        fontWeight: '700',
        color: '#0F172A',
        flexShrink: 1,
    },
    tradeTitle: {
        fontSize: 13,
        fontWeight: '600',
        color: '#1972ca',
        marginTop: 2,
    },
    metaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 4,
        gap: 4,
    },
    ratingText: {
        fontSize: 12,
        fontWeight: '600',
        color: '#334155',
    },
    dot: {
        color: '#94A3B8',
        marginHorizontal: 2,
    },
    locationText: {
        fontSize: 12,
        color: '#64748B',
        flexShrink: 1,
    },
    skillsRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
        marginTop: 12,
    },
    skillChip: {
        backgroundColor: '#EFF6FF',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 999,
    },
    skillText: {
        fontSize: 11,
        fontWeight: '600',
        color: '#1972ca',
    },
    cardFooter: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginTop: 14,
        paddingTop: 10,
        borderTopWidth: 1,
        borderTopColor: '#F1F5F9',
    },
    experienceText: {
        fontSize: 12,
        color: '#64748B',
        fontWeight: '500',
    },
    viewBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    viewBtnText: {
        fontSize: 13,
        fontWeight: '700',
        color: '#1972ca',
    },
    emptyState: {
        alignItems: 'center',
        paddingTop: 70,
        paddingHorizontal: 32,
    },
    emptyTitle: {
        fontSize: 17,
        fontWeight: '700',
        color: '#1E293B',
        marginTop: 14,
    },
    emptySubtitle: {
        fontSize: 13,
        color: '#64748B',
        textAlign: 'center',
        marginTop: 6,
        lineHeight: 20,
    },
    mapEmptyBanner: {
        position: 'absolute',
        bottom: 24,
        left: 20,
        right: 20,
        backgroundColor: 'rgba(15, 23, 42, 0.85)',
        padding: 12,
        borderRadius: 12,
        alignItems: 'center',
    },
    mapEmptyText: {
        color: '#FFFFFF',
        fontSize: 13,
        fontWeight: '600',
    },
});

export default ServiceProvidersScreen;
