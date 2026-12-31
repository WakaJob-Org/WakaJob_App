import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import api from './api';
import authService from './authService';

const SETTINGS_STORAGE_KEY = '@wakajob:settings_prefs';

export type AppLanguage = 'en' | 'fr' | 'pidgin';
export type AppAppearance = 'light' | 'dark' | 'system';

export interface NotificationPreferences {
    pushNotifications: boolean;
    emailNotifications: boolean;
    applicationUpdates: boolean;
    newMessages: boolean;
    relevantOpportunities: boolean;
    promotionalUpdates: boolean;
    reminders: boolean;
}

export interface SecurityPreferences {
    twoFactorEnabled: boolean;
    securityAlerts: boolean;
}

export interface LoginHistoryEntry {
    id: string;
    device: string;
    location: string;
    timestamp: string;
    isCurrent: boolean;
}

export interface AppSettingsPreferences {
    notifications: NotificationPreferences;
    language: AppLanguage;
    appearance: AppAppearance;
    security: SecurityPreferences;
}

export const DEFAULT_SETTINGS: AppSettingsPreferences = {
    notifications: {
        pushNotifications: true,
        emailNotifications: true,
        applicationUpdates: true,
        newMessages: true,
        relevantOpportunities: true,
        promotionalUpdates: false,
        reminders: true,
    },
    language: 'en',
    appearance: 'light',
    security: {
        twoFactorEnabled: false,
        securityAlerts: true,
    },
};

const settingsService = {
    async getPreferences(): Promise<AppSettingsPreferences> {
        let localPrefs: AppSettingsPreferences = { ...DEFAULT_SETTINGS };
        try {
            const raw = await AsyncStorage.getItem(SETTINGS_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                localPrefs = {
                    ...DEFAULT_SETTINGS,
                    ...parsed,
                    notifications: {
                        ...DEFAULT_SETTINGS.notifications,
                        ...(parsed.notifications || {}),
                    },
                    security: {
                        ...DEFAULT_SETTINGS.security,
                        ...(parsed.security || {}),
                    },
                };
            }
        } catch (err) {
            console.warn('[SettingsService] Failed to read local preferences:', err);
        }

        // Attempt to hydrate notification preferences from backend if available
        try {
            const res = await api.get('/notifications/preferences');
            const remote = res.data?.data || res.data;
            if (remote && typeof remote === 'object') {
                localPrefs.notifications = {
                    ...localPrefs.notifications,
                    ...(remote.push_notifications !== undefined ? { pushNotifications: Boolean(remote.push_notifications) } : {}),
                    ...(remote.email_notifications !== undefined ? { emailNotifications: Boolean(remote.email_notifications) } : {}),
                    ...(remote.application_updates !== undefined ? { applicationUpdates: Boolean(remote.application_updates) } : {}),
                    ...(remote.new_messages !== undefined ? { newMessages: Boolean(remote.new_messages) } : {}),
                    ...(remote.relevant_opportunities !== undefined ? { relevantOpportunities: Boolean(remote.relevant_opportunities) } : {}),
                    ...(remote.promotional_updates !== undefined ? { promotionalUpdates: Boolean(remote.promotional_updates) } : {}),
                    ...(remote.reminders !== undefined ? { reminders: Boolean(remote.reminders) } : {}),
                };
                await AsyncStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(localPrefs));
            }
        } catch {
            // Backend endpoint may not be deployed yet; local storage remains authoritative
        }

        return localPrefs;
    },

    async savePreferences(prefs: AppSettingsPreferences): Promise<void> {
        try {
            await AsyncStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(prefs));
        } catch (err) {
            console.warn('[SettingsService] Failed to persist local preferences:', err);
        }

        try {
            await api.put('/notifications/preferences', {
                push_notifications: prefs.notifications.pushNotifications,
                email_notifications: prefs.notifications.emailNotifications,
                application_updates: prefs.notifications.applicationUpdates,
                new_messages: prefs.notifications.newMessages,
                relevant_opportunities: prefs.notifications.relevantOpportunities,
                promotional_updates: prefs.notifications.promotionalUpdates,
                reminders: prefs.notifications.reminders,
            });
        } catch {
            // Graceful fallback when endpoint is unavailable
        }
    },

    async changePassword(currentPassword: string, newPassword: string): Promise<{ message: string }> {
        try {
            const res = await api.put('/auth/change-password', {
                current_password: currentPassword,
                new_password: newPassword,
            });
            return { message: res.data?.message || 'Password updated successfully' };
        } catch (err: any) {
            const msg =
                err?.response?.data?.message ||
                err?.response?.data?.error ||
                err?.message ||
                'Unable to update password right now.';
            throw new Error(msg);
        }
    },

    async requestEmailChange(newEmail: string): Promise<{ message: string }> {
        try {
            const res = await api.post('/auth/change-email', { email: newEmail.trim().toLowerCase() });
            return { message: res.data?.message || 'Verification code sent to your new email.' };
        } catch (err: any) {
            const msg =
                err?.response?.data?.message ||
                err?.response?.data?.error ||
                err?.message ||
                'Unable to send verification code.';
            throw new Error(msg);
        }
    },

    async verifyEmailChange(newEmail: string, otp: string): Promise<{ message: string }> {
        try {
            const res = await api.post('/auth/verify-otp', {
                email: newEmail.trim().toLowerCase(),
                otp: otp.trim(),
                type: 'email_change',
            });
            return { message: res.data?.message || 'Email updated successfully.' };
        } catch (err: any) {
            const msg =
                err?.response?.data?.message ||
                err?.response?.data?.error ||
                err?.message ||
                'Invalid or expired verification code.';
            throw new Error(msg);
        }
    },

    async getLoginHistory(): Promise<LoginHistoryEntry[]> {
        try {
            const res = await api.get('/auth/login-history');
            const items = res.data?.data || res.data;
            if (Array.isArray(items) && items.length > 0) {
                return items;
            }
        } catch {
            // Fallback to current device entry
        }

        return [
            {
                id: 'current-device',
                device: `${Platform.OS === 'ios' ? 'iPhone / iOS' : Platform.OS === 'android' ? 'Android Device' : 'Web Browser'} (This Device)`,
                location: 'Cameroon',
                timestamp: 'Active now',
                isCurrent: true,
            },
        ];
    },

    async deleteAccount(password?: string): Promise<void> {
        try {
            await api.delete('/auth/account', password ? { headers: { 'x-confirm-password': password } } : undefined);
        } catch (err: any) {
            const status = err?.response?.status;
            if (status && status !== 404) {
                const msg =
                    err?.response?.data?.message ||
                    err?.response?.data?.error ||
                    err?.message ||
                    'Failed to delete account.';
                throw new Error(msg);
            }
            // If endpoint is 404, still clear local session
        }
        await authService.logout();
    },
};

export default settingsService;
