import AsyncStorage from '@react-native-async-storage/async-storage';
import api from './api';
import authService from './authService';

export interface ProviderExperience {
    id: string;
    job_title: string;
    company_name: string;
    duration_years: string;
    comment?: string;
    key_achievement?: string;
}

export interface ServiceProvider {
    id: string;
    full_name: string;
    trade_title?: string;
    service_category?: string;
    bio?: string;
    skills?: string[];
    years_in_business?: number;
    location?: string;
    latitude?: number;
    longitude?: number;
    service_radius_km?: number;
    distance_km?: number;
    is_public?: boolean;
    is_verified?: boolean;
    rating?: number;
    reviews_count?: number;
    profile_image_url?: string | null;
    portfolio_images?: string[];
    work_experiences?: ProviderExperience[];
    phone_number?: string;
    whatsapp_number?: string;
}

export interface ProviderQueryParams {
    search?: string;
    category?: string;
    location?: string;
    lat?: number;
    lng?: number;
    radius_km?: number;
    verified_only?: boolean;
}

export interface PublicShowcaseSettings {
    is_public: boolean;
    trade_title: string;
    service_category: string;
    service_area: string;
    years_in_business: string;
}

const SHOWCASE_KEY = (userId: string) => `@wakajob:public_showcase:${userId}`;

const normalizeProvider = (raw: any): ServiceProvider => ({
    id: String(raw.id || raw._id || ''),
    full_name: raw.full_name || raw.name || 'Service Provider',
    trade_title: raw.trade_title || raw.skill_category || raw.service_category || 'Skilled Tradesperson',
    service_category: raw.service_category || raw.skill_category || 'General Trade',
    bio: raw.bio || '',
    skills: Array.isArray(raw.skills)
        ? raw.skills
        : typeof raw.skills === 'string'
            ? raw.skills.split(',').map((s: string) => s.trim()).filter(Boolean)
            : [],
    years_in_business: raw.years_in_business ? Number(raw.years_in_business) : undefined,
    location: raw.location || raw.service_area || '',
    latitude: raw.latitude !== undefined && raw.latitude !== null ? Number(raw.latitude) : undefined,
    longitude: raw.longitude !== undefined && raw.longitude !== null ? Number(raw.longitude) : undefined,
    service_radius_km: raw.service_radius_km ? Number(raw.service_radius_km) : 15,
    distance_km: raw.distance_km !== undefined ? Number(raw.distance_km) : undefined,
    is_public: raw.is_public !== false,
    is_verified: Boolean(raw.is_verified || raw.verification_status === 'approved'),
    rating: raw.rating !== undefined ? Number(raw.rating) : 4.8,
    reviews_count: raw.reviews_count !== undefined ? Number(raw.reviews_count) : 0,
    profile_image_url: raw.profile_image_url || raw.avatar_url || null,
    portfolio_images: Array.isArray(raw.portfolio_images) ? raw.portfolio_images : [],
    work_experiences: Array.isArray(raw.work_experiences) ? raw.work_experiences : [],
    phone_number: raw.phone_number || raw.phone || undefined,
    whatsapp_number: raw.whatsapp_number || raw.phone_number || raw.phone || undefined,
});

const providerService = {
    async getPublicProviders(params: ProviderQueryParams = {}): Promise<ServiceProvider[]> {
        const query = new URLSearchParams();
        if (params.search?.trim()) query.append('search', params.search.trim());
        if (params.category && params.category !== 'All') query.append('category', params.category);
        if (params.location?.trim()) query.append('location', params.location.trim());
        if (params.lat !== undefined) query.append('lat', String(params.lat));
        if (params.lng !== undefined) query.append('lng', String(params.lng));
        if (params.radius_km !== undefined) query.append('radius_km', String(params.radius_km));
        if (params.verified_only) query.append('verified_only', 'true');

        const qs = query.toString() ? `?${query.toString()}` : '';
        try {
            const res = await api.get(`/providers${qs}`);
            const list = res.data?.data || res.data?.providers || res.data || [];
            return Array.isArray(list) ? list.map(normalizeProvider) : [];
        } catch {
            // Try alternate endpoint path /profiles/public
            try {
                const res = await api.get(`/profiles/public${qs}`);
                const list = res.data?.data || res.data?.profiles || res.data || [];
                return Array.isArray(list) ? list.map(normalizeProvider) : [];
            } catch {
                return [];
            }
        }
    },

    async getProviderById(id: string): Promise<ServiceProvider | null> {
        try {
            const res = await api.get(`/providers/${id}`);
            const data = res.data?.data || res.data;
            return data ? normalizeProvider(data) : null;
        } catch {
            return null;
        }
    },

    async getShowcaseSettings(userId: string): Promise<PublicShowcaseSettings> {
        try {
            const raw = await AsyncStorage.getItem(SHOWCASE_KEY(userId));
            if (raw) {
                return JSON.parse(raw);
            }
        } catch {
            // ignore
        }
        return {
            is_public: false,
            trade_title: '',
            service_category: '',
            service_area: '',
            years_in_business: '',
        };
    },

    async saveShowcaseSettings(userId: string, settings: PublicShowcaseSettings): Promise<void> {
        try {
            await AsyncStorage.setItem(SHOWCASE_KEY(userId), JSON.stringify(settings));
        } catch (err) {
            console.warn('[ProviderService] Failed to cache showcase settings:', err);
        }

        try {
            await authService.updateProfile(userId, {
                is_public: settings.is_public,
                trade_title: settings.trade_title,
                service_category: settings.service_category,
                location: settings.service_area,
                years_in_business: settings.years_in_business ? Number(settings.years_in_business) : undefined,
            });
        } catch {
            // Backend may not have all public directory columns yet; local cache preserved
        }
    },

    async recordContact(providerId: string, channel: 'chat' | 'call' | 'whatsapp'): Promise<void> {
        try {
            await api.post(`/providers/${providerId}/contact`, { channel });
        } catch {
            // Optional analytics endpoint
        }
    },
};

export default providerService;
