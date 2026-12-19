import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { jwtDecode } from 'jwt-decode';
import api from './api';

// The backend currently has no delete endpoint for notifications (only list /
// mark read / mark all read). Deleting asks the server first; if the server
// does not support it, the notification is hidden for this account on this
// phone instead. The hidden list is keyed by user id, so another account
// logging in on the same phone never inherits it.
const HIDDEN_KEY_PREFIX = 'wakajob_hidden_notifications_';

const hiddenKey = async (): Promise<string | null> => {
    try {
        const token = await SecureStore.getItemAsync('auth_token');
        if (!token) return null;
        const decoded: any = jwtDecode(token);
        const id = decoded?.sub || decoded?.id;
        return id ? `${HIDDEN_KEY_PREFIX}${id}` : null;
    } catch {
        return null;
    }
};

const loadHidden = async (): Promise<Set<string>> => {
    try {
        const key = await hiddenKey();
        if (!key) return new Set();
        const raw = await AsyncStorage.getItem(key);
        const parsed = raw ? JSON.parse(raw) : [];
        return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
    } catch {
        return new Set();
    }
};

const addHidden = async (ids: string[]): Promise<void> => {
    try {
        const key = await hiddenKey();
        if (!key) return;
        const hidden = await loadHidden();
        ids.forEach((id) => hidden.add(String(id)));
        await AsyncStorage.setItem(key, JSON.stringify([...hidden]));
    } catch {
        // best effort
    }
};

// 404 / 405 / 501 mean "this server has no such endpoint".
const endpointMissing = (error: any): boolean => {
    const status = error?.response?.status;
    return status === 404 || status === 405 || status === 501;
};

export interface NotificationData {
    id: string;
    type: 'application_received' | 'application_accepted' | 'job_match' | 'profile_viewed' | 'message';
    title: string;
    description: string;
    time: string;
    isUnread: boolean;
    created_at?: string;
    // The job this notification is about, when the backend includes one.
    jobId?: string;
}

const timeAgo = (iso?: string): string => {
    if (!iso) return '';
    const diff = Date.now() - new Date(iso).getTime();
    if (isNaN(diff)) return '';
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    return days < 30 ? `${days}d ago` : new Date(iso).toLocaleDateString();
};

// The job a notification refers to, wherever the backend put its id (top level,
// or inside a data / metadata / payload object).
const jobIdOf = (n: any): string | undefined => {
    const nested = n?.data || n?.metadata || n?.payload || {};
    const id =
        n?.job_id ?? n?.jobId ?? n?.job?.id ??
        nested?.job_id ?? nested?.jobId ?? nested?.job?.id ??
        // some backends use a generic reference id plus a type
        (/job|application/i.test(String(n?.reference_type ?? n?.related_type ?? n?.entity_type ?? ''))
            ? (n?.reference_id ?? n?.related_id ?? n?.entity_id)
            : undefined);
    return id ? String(id) : undefined;
};

// The backend's exact field names are not documented in the app, so accept the
// common variants (is_read / read / isRead, message / body, ...) and map them
// onto the shape the screen uses.
const normalize = (n: any): NotificationData => {
    const created = n.created_at || n.createdAt || n.timestamp;
    const read = n.is_read ?? n.isRead ?? n.read ?? (n.read_at ? true : false);
    return {
        id: String(n.id ?? n._id ?? n.notification_id),
        type: n.type || 'job_match',
        title: n.title || n.subject || 'Notification',
        description: n.description || n.message || n.body || n.content || '',
        time: n.time || timeAgo(created),
        isUnread: n.isUnread ?? !read,
        created_at: created,
        jobId: jobIdOf(n),
    };
};

const notificationService = {
    // Throws on failure so the screen can show the real error instead of
    // silently falling back to fake data.
    getNotifications: async (): Promise<NotificationData[]> => {
        const response = await api.get('/notifications');
        const raw = response.data;
        const list = Array.isArray(raw)
            ? raw
            : Array.isArray(raw?.notifications) ? raw.notifications
            : Array.isArray(raw?.data) ? raw.data
            : Array.isArray(raw?.data?.notifications) ? raw.data.notifications
            : Array.isArray(raw?.results) ? raw.results
            : null;
        if (!list) {
            console.warn('Unexpected /notifications response shape:', typeof raw, raw);
            return [];
        }
        const hidden = await loadHidden();
        return list.map(normalize).filter((n: NotificationData) => !hidden.has(n.id));
    },

    deleteNotification: async (notificationId: string): Promise<void> => {
        try {
            await api.delete(`/notifications/${notificationId}`);
        } catch (error: any) {
            if (endpointMissing(error)) {
                await addHidden([notificationId]);
                return;
            }
            throw error?.response?.data?.message || 'Failed to delete notification';
        }
    },

    // Deletes everything currently shown.
    deleteAllNotifications: async (notificationIds: string[]): Promise<void> => {
        try {
            await api.delete('/notifications');
        } catch (error: any) {
            if (endpointMissing(error)) {
                await addHidden(notificationIds);
                return;
            }
            throw error?.response?.data?.message || 'Failed to clear notifications';
        }
    },

    markAsRead: async (notificationId: string) => {
        try {
            const response = await api.put(`/notifications/${notificationId}/read`);
            return response.data;
        } catch (error: any) {
            throw error.response?.data?.message || 'Failed to mark notification as read';
        }
    },

    markAllAsRead: async () => {
        try {
            const response = await api.put('/notifications/read-all');
            return response.data;
        } catch (error: any) {
            throw error.response?.data?.message || 'Failed to mark all notifications as read';
        }
    }
};

export default notificationService;
