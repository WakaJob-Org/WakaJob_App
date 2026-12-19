import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { jwtDecode } from 'jwt-decode';
import type { Job } from './jobService';

// A saved copy of an employer's own listings (and the applicants of each), so
// the My Listings screen can open instantly instead of re-downloading everything
// every time. It is stored per account (key includes the user id), refreshed when
// the user pulls to refresh, and thrown away when they post/edit a job or log out.

export interface SavedEmployerJobs {
    jobs: Job[];
    applicantsByJob: Record<string, any[]>;
    savedAt: number;
}

const KEY_PREFIX = 'wakajob_employer_jobs_';

// The signed-in user's id, read from the stored login token - no network call.
export const currentUserId = async (): Promise<string | null> => {
    try {
        const token = await SecureStore.getItemAsync('auth_token');
        if (!token) return null;
        const decoded: any = jwtDecode(token);
        return decoded?.sub || decoded?.id || null;
    } catch {
        return null;
    }
};

export const loadEmployerJobs = async (userId: string): Promise<SavedEmployerJobs | null> => {
    try {
        const raw = await AsyncStorage.getItem(KEY_PREFIX + userId);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.jobs)) return null;
        return {
            jobs: parsed.jobs,
            applicantsByJob: parsed.applicantsByJob || {},
            savedAt: parsed.savedAt || 0,
        };
    } catch {
        return null;
    }
};

export const saveEmployerJobs = async (
    userId: string,
    data: { jobs: Job[]; applicantsByJob: Record<string, any[]> }
): Promise<void> => {
    try {
        await AsyncStorage.setItem(
            KEY_PREFIX + userId,
            JSON.stringify({ ...data, savedAt: Date.now() })
        );
    } catch (e) {
        console.warn('Failed to save employer jobs locally:', e);
    }
};

// Forget the saved copy (for every account on this phone), so the next time the
// screen opens it downloads fresh data.
export const invalidateEmployerJobs = async (): Promise<void> => {
    try {
        const keys = await AsyncStorage.getAllKeys();
        const mine = keys.filter((k) => k.startsWith(KEY_PREFIX));
        if (mine.length > 0) await AsyncStorage.multiRemove(mine);
    } catch (e) {
        console.warn('Failed to clear saved employer jobs:', e);
    }
};
