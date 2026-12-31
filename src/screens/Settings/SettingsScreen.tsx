import React, { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Linking,
    Modal,
    ScrollView,
    StyleSheet,
    Switch,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import Header from '../../components/Header';
import CONFIG from '../../config';
import { useAuth } from '../../context/AuthContext';
import authService from '../../services/authService';
import settingsService, {
    AppAppearance,
    AppLanguage,
    AppSettingsPreferences,
    DEFAULT_SETTINGS,
    LoginHistoryEntry,
    NotificationPreferences,
} from '../../services/settingsService';

type ActiveOverlay =
    | null
    | 'personalInfo'
    | 'editName'
    | 'editPhone'
    | 'editEmail'
    | 'security'
    | 'changePassword'
    | 'loginHistory'
    | 'deleteAccount'
    | 'language'
    | 'appearance'
    | 'helpCenter'
    | 'privacyPolicy'
    | 'about';

const LANGUAGE_LABELS: Record<AppLanguage, string> = {
    en: 'English (EN)',
    fr: 'Français (FR)',
    pidgin: 'Pidgin (CM)',
};

const APPEARANCE_LABELS: Record<AppAppearance, string> = {
    light: 'Light Mode',
    dark: 'Dark Mode',
    system: 'System Default',
};

const SettingsScreen: React.FC = () => {
    const { user, logout, updateUser, refreshUser } = useAuth();
    const navigation = useNavigation<any>();

    const [prefs, setPrefs] = useState<AppSettingsPreferences>(DEFAULT_SETTINGS);
    const [loadingPrefs, setLoadingPrefs] = useState(true);
    const [showGranularNotifications, setShowGranularNotifications] = useState(false);
    const [overlay, setOverlay] = useState<ActiveOverlay>(null);

    // Inline Personal Info states
    const [nameInput, setNameInput] = useState('');
    const [phoneInput, setPhoneInput] = useState('');
    const [emailInput, setEmailInput] = useState('');
    const [emailOtp, setEmailOtp] = useState('');
    const [emailOtpSent, setEmailOtpSent] = useState(false);
    const [savingField, setSavingField] = useState(false);

    // Change Password states
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showCurrentPw, setShowCurrentPw] = useState(false);
    const [showNewPw, setShowNewPw] = useState(false);
    const [showConfirmPw, setShowConfirmPw] = useState(false);

    // Login History & Delete Account
    const [loginHistory, setLoginHistory] = useState<LoginHistoryEntry[]>([]);
    const [loadingHistory, setLoadingHistory] = useState(false);
    const [deleteConfirmText, setDeleteConfirmText] = useState('');

    useEffect(() => {
        let mounted = true;
        settingsService.getPreferences().then((loaded) => {
            if (mounted) {
                setPrefs(loaded);
                setLoadingPrefs(false);
            }
        });
        return () => {
            mounted = false;
        };
    }, []);

    const persistPrefs = (updater: (prev: AppSettingsPreferences) => AppSettingsPreferences) => {
        setPrefs((prev) => {
            const next = updater(prev);
            settingsService.savePreferences(next);
            return next;
        });
    };

    const toggleNotification = (key: keyof NotificationPreferences, value: boolean) => {
        persistPrefs((prev) => ({
            ...prev,
            notifications: {
                ...prev.notifications,
                [key]: value,
            },
        }));
    };

    const openPersonalInfo = () => {
        setNameInput(user?.full_name || user?.name || '');
        setPhoneInput(user?.phone_number || user?.phone || '');
        setEmailInput(user?.email || '');
        setEmailOtp('');
        setEmailOtpSent(false);
        setOverlay('personalInfo');
    };

    const handleSaveName = async () => {
        const trimmed = nameInput.trim();
        if (!trimmed) {
            Alert.alert('Validation', 'Please enter your full name.');
            return;
        }
        setSavingField(true);
        try {
            if (user?.id) {
                await authService.updateProfile(user.id, { full_name: trimmed });
            }
            updateUser({ full_name: trimmed, name: trimmed });
            Alert.alert('Saved', 'Your name has been updated.');
            setOverlay('personalInfo');
        } catch (err: any) {
            Alert.alert('Error', err?.message || 'Failed to update name.');
        } finally {
            setSavingField(false);
        }
    };

    const handleSavePhone = async () => {
        const trimmed = phoneInput.trim();
        if (trimmed.length < 6) {
            Alert.alert('Validation', 'Please enter a valid phone number.');
            return;
        }
        setSavingField(true);
        try {
            if (user?.id) {
                await authService.updateProfile(user.id, { phone_number: trimmed });
            }
            updateUser({ phone_number: trimmed, phone: trimmed });
            Alert.alert('Saved', 'Your phone number has been updated.');
            setOverlay('personalInfo');
        } catch (err: any) {
            Alert.alert('Error', err?.message || 'Failed to update phone number.');
        } finally {
            setSavingField(false);
        }
    };

    const handleRequestEmailOtp = async () => {
        const trimmed = emailInput.trim().toLowerCase();
        if (!trimmed.includes('@')) {
            Alert.alert('Validation', 'Please enter a valid email address.');
            return;
        }
        setSavingField(true);
        try {
            const res = await settingsService.requestEmailChange(trimmed);
            setEmailOtpSent(true);
            Alert.alert('Code Sent', res.message);
        } catch (err: any) {
            Alert.alert('Error', err?.message || 'Could not send OTP to new email.');
        } finally {
            setSavingField(false);
        }
    };

    const handleVerifyEmailOtp = async () => {
        if (emailOtp.trim().length < 4) {
            Alert.alert('Validation', 'Enter the verification code sent to your email.');
            return;
        }
        setSavingField(true);
        try {
            const res = await settingsService.verifyEmailChange(emailInput, emailOtp);
            updateUser({ email: emailInput.trim().toLowerCase() });
            await refreshUser();
            Alert.alert('Email Updated', res.message);
            setEmailOtpSent(false);
            setEmailOtp('');
            setOverlay('personalInfo');
        } catch (err: any) {
            Alert.alert('Verification Failed', err?.message || 'Invalid code.');
        } finally {
            setSavingField(false);
        }
    };

    const handleChangePassword = async () => {
        if (!currentPassword || !newPassword || !confirmPassword) {
            Alert.alert('Validation', 'Please fill in all password fields.');
            return;
        }
        if (newPassword.length < 6) {
            Alert.alert('Validation', 'New password must be at least 6 characters.');
            return;
        }
        if (newPassword !== confirmPassword) {
            Alert.alert('Validation', 'New passwords do not match.');
            return;
        }
        setSavingField(true);
        try {
            const res = await settingsService.changePassword(currentPassword, newPassword);
            Alert.alert('Success', res.message);
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
            setOverlay('security');
        } catch (err: any) {
            Alert.alert('Error', err?.message || 'Failed to change password.');
        } finally {
            setSavingField(false);
        }
    };

    const openLoginHistory = async () => {
        setOverlay('loginHistory');
        setLoadingHistory(true);
        const entries = await settingsService.getLoginHistory();
        setLoginHistory(entries);
        setLoadingHistory(false);
    };

    const handleDeleteAccount = async () => {
        if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
            Alert.alert('Confirmation Required', 'Type DELETE to permanently delete your account.');
            return;
        }
        setSavingField(true);
        try {
            await settingsService.deleteAccount();
            setOverlay(null);
            await logout();
        } catch (err: any) {
            Alert.alert('Error', err?.message || 'Could not delete account.');
        } finally {
            setSavingField(false);
        }
    };

    const renderSettingItem = (
        icon: any,
        title: string,
        subtitle?: string,
        onPress?: () => void,
        isDestructive?: boolean
    ) => (
        <TouchableOpacity style={styles.settingItem} onPress={onPress} disabled={!onPress}>
            <View style={[styles.iconContainer, isDestructive && styles.destructiveIconContainer]}>
                <Ionicons name={icon} size={22} color={isDestructive ? '#FF3B30' : '#1972ca'} />
            </View>
            <View style={styles.settingTextContainer}>
                <Text style={[styles.settingTitle, isDestructive && styles.destructiveText]}>{title}</Text>
                {subtitle ? <Text style={styles.settingSubtitle}>{subtitle}</Text> : null}
            </View>
            {onPress ? <Ionicons name="chevron-forward" size={20} color="#CBD5E1" /> : null}
        </TouchableOpacity>
    );

    const renderToggleItem = (
        icon: any,
        title: string,
        subtitle: string,
        value: boolean,
        onValueChange: (v: boolean) => void
    ) => (
        <View style={styles.settingItem}>
            <View style={styles.iconContainer}>
                <Ionicons name={icon} size={22} color="#1972ca" />
            </View>
            <View style={styles.settingTextContainer}>
                <Text style={styles.settingTitle}>{title}</Text>
                <Text style={styles.settingSubtitle}>{subtitle}</Text>
            </View>
            <Switch
                value={value}
                onValueChange={onValueChange}
                trackColor={{ false: '#E2E8F0', true: '#1972ca' }}
                thumbColor="#FFFFFF"
                disabled={loadingPrefs}
            />
        </View>
    );

    const renderModalHeader = (title: string, backTo?: ActiveOverlay) => (
        <View style={styles.modalHeader}>
            <TouchableOpacity
                onPress={() => setOverlay(backTo ?? null)}
                style={styles.modalBackBtn}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
                <Ionicons name={backTo ? 'arrow-back' : 'close'} size={22} color="#1E293B" />
            </TouchableOpacity>
            <Text style={styles.modalTitle}>{title}</Text>
            <View style={{ width: 32 }} />
        </View>
    );

    return (
        <View style={styles.container}>
            <Header
                title="Settings"
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showSettings={false}
            />
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Account</Text>
                    <View style={styles.sectionCard}>
                        {renderSettingItem(
                            'person-outline',
                            'Personal Information',
                            user?.full_name || 'Change your name and contact details',
                            openPersonalInfo
                        )}
                        <View style={styles.divider} />
                        {renderSettingItem(
                            'lock-closed-outline',
                            'Security',
                            'Password, 2FA, login history & devices',
                            () => setOverlay('security')
                        )}
                    </View>
                </View>

                <View style={styles.section}>
                    <View style={styles.sectionHeaderRow}>
                        <Text style={styles.sectionTitle}>Notifications</Text>
                        <TouchableOpacity onPress={() => setShowGranularNotifications((v) => !v)}>
                            <Text style={styles.sectionActionText}>
                                {showGranularNotifications ? 'Hide Details' : 'Customize'}
                            </Text>
                        </TouchableOpacity>
                    </View>
                    <View style={styles.sectionCard}>
                        {renderToggleItem(
                            'notifications-outline',
                            'Push Notifications',
                            'Receive job alerts and updates',
                            prefs.notifications.pushNotifications,
                            (v) => toggleNotification('pushNotifications', v)
                        )}
                        <View style={styles.divider} />
                        {renderToggleItem(
                            'mail-outline',
                            'Email Notifications',
                            'Summary of job activity and news',
                            prefs.notifications.emailNotifications,
                            (v) => toggleNotification('emailNotifications', v)
                        )}

                        {showGranularNotifications && (
                            <>
                                <View style={styles.divider} />
                                {renderToggleItem(
                                    'briefcase-outline',
                                    'Application Updates',
                                    'Status changes and interview invites',
                                    prefs.notifications.applicationUpdates,
                                    (v) => toggleNotification('applicationUpdates', v)
                                )}
                                <View style={styles.divider} />
                                {renderToggleItem(
                                    'chatbubble-ellipses-outline',
                                    'New Messages',
                                    'Alerts when employers or workers message you',
                                    prefs.notifications.newMessages,
                                    (v) => toggleNotification('newMessages', v)
                                )}
                                <View style={styles.divider} />
                                {renderToggleItem(
                                    'compass-outline',
                                    'Relevant Opportunities',
                                    'Nearby jobs matching your skills',
                                    prefs.notifications.relevantOpportunities,
                                    (v) => toggleNotification('relevantOpportunities', v)
                                )}
                                <View style={styles.divider} />
                                {renderToggleItem(
                                    'megaphone-outline',
                                    'Promotional Updates',
                                    'Tips, announcements, and platform news',
                                    prefs.notifications.promotionalUpdates,
                                    (v) => toggleNotification('promotionalUpdates', v)
                                )}
                                <View style={styles.divider} />
                                {renderToggleItem(
                                    'alarm-outline',
                                    'Reminders',
                                    'Interview reminders and incomplete profile nudges',
                                    prefs.notifications.reminders,
                                    (v) => toggleNotification('reminders', v)
                                )}
                            </>
                        )}
                    </View>
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Preferences</Text>
                    <View style={styles.sectionCard}>
                        {renderSettingItem(
                            'globe-outline',
                            'Language',
                            LANGUAGE_LABELS[prefs.language],
                            () => setOverlay('language')
                        )}
                        <View style={styles.divider} />
                        {renderSettingItem(
                            'color-palette-outline',
                            'Appearance',
                            APPEARANCE_LABELS[prefs.appearance],
                            () => setOverlay('appearance')
                        )}
                    </View>
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Support</Text>
                    <View style={styles.sectionCard}>
                        {renderSettingItem(
                            'help-circle-outline',
                            'Help Center',
                            'FAQs and technical support',
                            () => setOverlay('helpCenter')
                        )}
                        <View style={styles.divider} />
                        {renderSettingItem(
                            'shield-checkmark-outline',
                            'Privacy Policy',
                            'How we handle your data',
                            () => setOverlay('privacyPolicy')
                        )}
                        <View style={styles.divider} />
                        {renderSettingItem(
                            'information-circle-outline',
                            'About WakaJob',
                            `v${CONFIG.VERSION}`,
                            () => setOverlay('about')
                        )}
                    </View>
                </View>

                <View style={[styles.section, { marginBottom: 40 }]}>
                    <View style={styles.sectionCard}>
                        {renderSettingItem('log-out-outline', 'Log Out', 'Sign out of your account', logout, true)}
                    </View>
                </View>
            </ScrollView>

            {/* Personal Information & Inline Edit Overlays */}
            <Modal visible={overlay === 'personalInfo'} animationType="slide" transparent onRequestClose={() => setOverlay(null)}>
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalSheet}>
                        {renderModalHeader('Personal Information')}
                        <ScrollView contentContainerStyle={styles.modalBody}>
                            <TouchableOpacity style={styles.inlineRow} onPress={() => setOverlay('editName')}>
                                <View>
                                    <Text style={styles.inlineLabel}>Full Name</Text>
                                    <Text style={styles.inlineValue}>{user?.full_name || 'Not set'}</Text>
                                </View>
                                <Text style={styles.editLink}>Edit</Text>
                            </TouchableOpacity>
                            <View style={styles.divider} />
                            <TouchableOpacity style={styles.inlineRow} onPress={() => setOverlay('editPhone')}>
                                <View>
                                    <Text style={styles.inlineLabel}>Phone Number</Text>
                                    <Text style={styles.inlineValue}>{user?.phone_number || user?.phone || 'Not set'}</Text>
                                </View>
                                <Text style={styles.editLink}>Edit</Text>
                            </TouchableOpacity>
                            <View style={styles.divider} />
                            <TouchableOpacity style={styles.inlineRow} onPress={() => setOverlay('editEmail')}>
                                <View>
                                    <Text style={styles.inlineLabel}>Email Address</Text>
                                    <Text style={styles.inlineValue}>{user?.email || 'Not set'}</Text>
                                </View>
                                <Text style={styles.editLink}>Change</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={styles.secondaryFullBtn}
                                onPress={() => {
                                    setOverlay(null);
                                    navigation.navigate('ProfileSetup');
                                }}
                            >
                                <Ionicons name="create-outline" size={18} color="#1972ca" />
                                <Text style={styles.secondaryFullBtnText}>Edit Full Profile & Work Experience</Text>
                            </TouchableOpacity>
                        </ScrollView>
                    </View>
                </View>
            </Modal>

            {/* Edit Name */}
            <Modal visible={overlay === 'editName'} animationType="fade" transparent onRequestClose={() => setOverlay('personalInfo')}>
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalSheet}>
                        {renderModalHeader('Edit Full Name', 'personalInfo')}
                        <View style={styles.modalBody}>
                            <Text style={styles.inputLabel}>Full Name</Text>
                            <TextInput
                                style={styles.input}
                                value={nameInput}
                                onChangeText={setNameInput}
                                placeholder="Enter your full name"
                                autoCapitalize="words"
                            />
                            <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveName} disabled={savingField}>
                                {savingField ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryBtnText}>Save Name</Text>}
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* Edit Phone */}
            <Modal visible={overlay === 'editPhone'} animationType="fade" transparent onRequestClose={() => setOverlay('personalInfo')}>
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalSheet}>
                        {renderModalHeader('Edit Phone Number', 'personalInfo')}
                        <View style={styles.modalBody}>
                            <Text style={styles.inputLabel}>Phone Number</Text>
                            <TextInput
                                style={styles.input}
                                value={phoneInput}
                                onChangeText={setPhoneInput}
                                placeholder="+237 6XX XXX XXX"
                                keyboardType="phone-pad"
                            />
                            <TouchableOpacity style={styles.primaryBtn} onPress={handleSavePhone} disabled={savingField}>
                                {savingField ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryBtnText}>Save Phone Number</Text>}
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* Edit Email + OTP */}
            <Modal visible={overlay === 'editEmail'} animationType="fade" transparent onRequestClose={() => setOverlay('personalInfo')}>
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalSheet}>
                        {renderModalHeader('Change Email Address', 'personalInfo')}
                        <View style={styles.modalBody}>
                            <Text style={styles.inputLabel}>New Email Address</Text>
                            <TextInput
                                style={styles.input}
                                value={emailInput}
                                onChangeText={setEmailInput}
                                placeholder="name@example.com"
                                keyboardType="email-address"
                                autoCapitalize="none"
                                editable={!emailOtpSent}
                            />
                            {emailOtpSent ? (
                                <>
                                    <Text style={[styles.inputLabel, { marginTop: 12 }]}>Verification Code (OTP)</Text>
                                    <TextInput
                                        style={styles.input}
                                        value={emailOtp}
                                        onChangeText={setEmailOtp}
                                        placeholder="Enter 6-digit code"
                                        keyboardType="number-pad"
                                    />
                                    <TouchableOpacity style={styles.primaryBtn} onPress={handleVerifyEmailOtp} disabled={savingField}>
                                        {savingField ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryBtnText}>Verify & Update Email</Text>}
                                    </TouchableOpacity>
                                </>
                            ) : (
                                <TouchableOpacity style={styles.primaryBtn} onPress={handleRequestEmailOtp} disabled={savingField}>
                                    {savingField ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryBtnText}>Send Verification Code</Text>}
                                </TouchableOpacity>
                            )}
                        </View>
                    </View>
                </View>
            </Modal>

            {/* Account Security Sheet */}
            <Modal visible={overlay === 'security'} animationType="slide" transparent onRequestClose={() => setOverlay(null)}>
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalSheet}>
                        {renderModalHeader('Account Security')}
                        <ScrollView contentContainerStyle={styles.modalBody}>
                            <View style={styles.sectionCard}>
                                {renderSettingItem(
                                    'key-outline',
                                    'Change Password',
                                    'Update your current password',
                                    () => setOverlay('changePassword')
                                )}
                                <View style={styles.divider} />
                                {renderToggleItem(
                                    'shield-outline',
                                    'Two-Factor Authentication',
                                    'Require a verification code on new logins',
                                    prefs.security.twoFactorEnabled,
                                    (v) =>
                                        persistPrefs((prev) => ({
                                            ...prev,
                                            security: { ...prev.security, twoFactorEnabled: v },
                                        }))
                                )}
                                <View style={styles.divider} />
                                {renderToggleItem(
                                    'alert-circle-outline',
                                    'Security Alerts',
                                    'Notify me of unrecognized sign-ins',
                                    prefs.security.securityAlerts,
                                    (v) =>
                                        persistPrefs((prev) => ({
                                            ...prev,
                                            security: { ...prev.security, securityAlerts: v },
                                        }))
                                )}
                                <View style={styles.divider} />
                                {renderSettingItem(
                                    'phone-portrait-outline',
                                    'Login History & Devices',
                                    'View active sessions and recent devices',
                                    openLoginHistory
                                )}
                                <View style={styles.divider} />
                                {renderSettingItem(
                                    'trash-outline',
                                    'Delete Account',
                                    'Permanently remove your account and data',
                                    () => {
                                        setDeleteConfirmText('');
                                        setOverlay('deleteAccount');
                                    },
                                    true
                                )}
                            </View>
                        </ScrollView>
                    </View>
                </View>
            </Modal>

            {/* Change Password Overlay */}
            <Modal visible={overlay === 'changePassword'} animationType="fade" transparent onRequestClose={() => setOverlay('security')}>
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalSheet}>
                        {renderModalHeader('Change Password', 'security')}
                        <View style={styles.modalBody}>
                            <Text style={styles.inputLabel}>Current Password</Text>
                            <View style={styles.passwordWrap}>
                                <TextInput
                                    style={styles.passwordInput}
                                    value={currentPassword}
                                    onChangeText={setCurrentPassword}
                                    placeholder="Current password"
                                    secureTextEntry={!showCurrentPw}
                                />
                                <TouchableOpacity onPress={() => setShowCurrentPw((v) => !v)}>
                                    <Ionicons name={showCurrentPw ? 'eye-off-outline' : 'eye-outline'} size={20} color="#64748B" />
                                </TouchableOpacity>
                            </View>

                            <Text style={[styles.inputLabel, { marginTop: 12 }]}>New Password</Text>
                            <View style={styles.passwordWrap}>
                                <TextInput
                                    style={styles.passwordInput}
                                    value={newPassword}
                                    onChangeText={setNewPassword}
                                    placeholder="At least 6 characters"
                                    secureTextEntry={!showNewPw}
                                />
                                <TouchableOpacity onPress={() => setShowNewPw((v) => !v)}>
                                    <Ionicons name={showNewPw ? 'eye-off-outline' : 'eye-outline'} size={20} color="#64748B" />
                                </TouchableOpacity>
                            </View>

                            <Text style={[styles.inputLabel, { marginTop: 12 }]}>Confirm New Password</Text>
                            <View style={styles.passwordWrap}>
                                <TextInput
                                    style={styles.passwordInput}
                                    value={confirmPassword}
                                    onChangeText={setConfirmPassword}
                                    placeholder="Repeat new password"
                                    secureTextEntry={!showConfirmPw}
                                />
                                <TouchableOpacity onPress={() => setShowConfirmPw((v) => !v)}>
                                    <Ionicons name={showConfirmPw ? 'eye-off-outline' : 'eye-outline'} size={20} color="#64748B" />
                                </TouchableOpacity>
                            </View>

                            <TouchableOpacity style={styles.primaryBtn} onPress={handleChangePassword} disabled={savingField}>
                                {savingField ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryBtnText}>Update Password</Text>}
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* Login History */}
            <Modal visible={overlay === 'loginHistory'} animationType="fade" transparent onRequestClose={() => setOverlay('security')}>
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalSheet}>
                        {renderModalHeader('Login History & Devices', 'security')}
                        <ScrollView contentContainerStyle={styles.modalBody}>
                            {loadingHistory ? (
                                <ActivityIndicator color="#1972ca" style={{ marginVertical: 20 }} />
                            ) : (
                                loginHistory.map((item) => (
                                    <View key={item.id} style={styles.historyCard}>
                                        <Ionicons name="phone-portrait-outline" size={24} color="#1972ca" />
                                        <View style={{ flex: 1, marginLeft: 12 }}>
                                            <Text style={styles.historyDevice}>{item.device}</Text>
                                            <Text style={styles.historyMeta}>
                                                {item.location} • {item.timestamp}
                                            </Text>
                                        </View>
                                        {item.isCurrent ? (
                                            <View style={styles.currentBadge}>
                                                <Text style={styles.currentBadgeText}>Active</Text>
                                            </View>
                                        ) : null}
                                    </View>
                                ))
                            )}
                        </ScrollView>
                    </View>
                </View>
            </Modal>

            {/* Delete Account */}
            <Modal visible={overlay === 'deleteAccount'} animationType="fade" transparent onRequestClose={() => setOverlay('security')}>
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalSheet}>
                        {renderModalHeader('Delete Account', 'security')}
                        <View style={styles.modalBody}>
                            <Text style={styles.warningText}>
                                This action is permanent and will remove your profile, applications, and saved jobs. Type DELETE below to confirm.
                            </Text>
                            <TextInput
                                style={styles.input}
                                value={deleteConfirmText}
                                onChangeText={setDeleteConfirmText}
                                placeholder="Type DELETE"
                                autoCapitalize="characters"
                            />
                            <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: '#FF3B30' }]} onPress={handleDeleteAccount} disabled={savingField}>
                                {savingField ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryBtnText}>Permanently Delete Account</Text>}
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* Language Picker */}
            <Modal visible={overlay === 'language'} animationType="fade" transparent onRequestClose={() => setOverlay(null)}>
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalSheet}>
                        {renderModalHeader('Select Language')}
                        <View style={styles.modalBody}>
                            {(Object.keys(LANGUAGE_LABELS) as AppLanguage[]).map((lang) => (
                                <TouchableOpacity
                                    key={lang}
                                    style={styles.optionRow}
                                    onPress={() => {
                                        persistPrefs((prev) => ({ ...prev, language: lang }));
                                        setOverlay(null);
                                    }}
                                >
                                    <Text style={styles.optionText}>{LANGUAGE_LABELS[lang]}</Text>
                                    {prefs.language === lang ? <Ionicons name="checkmark-circle" size={22} color="#1972ca" /> : null}
                                </TouchableOpacity>
                            ))}
                        </View>
                    </View>
                </View>
            </Modal>

            {/* Appearance Picker */}
            <Modal visible={overlay === 'appearance'} animationType="fade" transparent onRequestClose={() => setOverlay(null)}>
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalSheet}>
                        {renderModalHeader('Appearance')}
                        <View style={styles.modalBody}>
                            {(Object.keys(APPEARANCE_LABELS) as AppAppearance[]).map((mode) => (
                                <TouchableOpacity
                                    key={mode}
                                    style={styles.optionRow}
                                    onPress={() => {
                                        persistPrefs((prev) => ({ ...prev, appearance: mode }));
                                        setOverlay(null);
                                    }}
                                >
                                    <Text style={styles.optionText}>{APPEARANCE_LABELS[mode]}</Text>
                                    {prefs.appearance === mode ? <Ionicons name="checkmark-circle" size={22} color="#1972ca" /> : null}
                                </TouchableOpacity>
                            ))}
                        </View>
                    </View>
                </View>
            </Modal>

            {/* Help Center */}
            <Modal visible={overlay === 'helpCenter'} animationType="slide" transparent onRequestClose={() => setOverlay(null)}>
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalSheet}>
                        {renderModalHeader('Help Center')}
                        <ScrollView contentContainerStyle={styles.modalBody}>
                            <Text style={styles.infoHeading}>Frequently Asked Questions</Text>
                            <Text style={styles.infoParagraph}>
                                • How do I apply for a job? Open any job card, review the details, and tap Apply Now.
                            </Text>
                            <Text style={styles.infoParagraph}>
                                • How do employers get verified? Go to Profile → Verify Account and submit your ID and business details.
                            </Text>
                            <Text style={styles.infoParagraph}>
                                • Need direct assistance? Reach our support team anytime.
                            </Text>
                            <TouchableOpacity
                                style={styles.primaryBtn}
                                onPress={() => Linking.openURL('mailto:support@wakajob.com?subject=WakaJob%20Support')}
                            >
                                <Text style={styles.primaryBtnText}>Email Support (support@wakajob.com)</Text>
                            </TouchableOpacity>
                        </ScrollView>
                    </View>
                </View>
            </Modal>

            {/* Privacy Policy */}
            <Modal visible={overlay === 'privacyPolicy'} animationType="slide" transparent onRequestClose={() => setOverlay(null)}>
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalSheet}>
                        {renderModalHeader('Privacy Policy')}
                        <ScrollView contentContainerStyle={styles.modalBody}>
                            <Text style={styles.infoHeading}>Your Data on WakaJob</Text>
                            <Text style={styles.infoParagraph}>
                                WakaJob collects only the information required to connect skilled workers and employers: your profile details, location (when enabled for nearby jobs), and application messages.
                            </Text>
                            <Text style={styles.infoParagraph}>
                                We never sell your personal contact information. You can update your visibility, notification preferences, or delete your account at any time from Settings.
                            </Text>
                        </ScrollView>
                    </View>
                </View>
            </Modal>

            {/* About WakaJob */}
            <Modal visible={overlay === 'about'} animationType="fade" transparent onRequestClose={() => setOverlay(null)}>
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalSheet}>
                        {renderModalHeader('About WakaJob')}
                        <View style={styles.modalBody}>
                            <Text style={styles.aboutBrand}>WakaJob</Text>
                            <Text style={styles.aboutVersion}>Version {CONFIG.VERSION}</Text>
                            <Text style={styles.infoParagraph}>
                                WakaJob connects local tradespeople, service providers, and employers across Cameroon with fast discovery, verified profiles, and direct messaging.
                            </Text>
                        </View>
                    </View>
                </View>
            </Modal>
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#F8FAFC',
    },
    scrollContent: {
        padding: 20,
    },
    section: {
        marginBottom: 25,
    },
    sectionHeaderRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 10,
        marginHorizontal: 5,
    },
    sectionTitle: {
        fontSize: 14,
        fontWeight: 'bold',
        color: '#64748B',
        textTransform: 'uppercase',
        letterSpacing: 1,
        marginBottom: 10,
        marginLeft: 5,
    },
    sectionActionText: {
        fontSize: 13,
        fontWeight: '600',
        color: '#1972ca',
    },
    sectionCard: {
        backgroundColor: '#FFFFFF',
        borderRadius: 20,
        padding: 5,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 10,
        elevation: 2,
    },
    settingItem: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 15,
    },
    iconContainer: {
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: '#f1f7ff',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 15,
    },
    destructiveIconContainer: {
        backgroundColor: '#FFF5F5',
    },
    settingTextContainer: {
        flex: 1,
    },
    settingTitle: {
        fontSize: 16,
        fontWeight: '600',
        color: '#1E293B',
    },
    destructiveText: {
        color: '#FF3B30',
    },
    settingSubtitle: {
        fontSize: 13,
        color: '#64748B',
        marginTop: 2,
    },
    divider: {
        height: 1,
        backgroundColor: '#F1F5F9',
        marginHorizontal: 15,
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
        maxHeight: '85%',
        paddingBottom: 24,
    },
    modalHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingVertical: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#F1F5F9',
    },
    modalBackBtn: {
        width: 32,
        height: 32,
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalTitle: {
        fontSize: 17,
        fontWeight: '700',
        color: '#0F172A',
    },
    modalBody: {
        padding: 20,
    },
    inlineRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 14,
    },
    inlineLabel: {
        fontSize: 12,
        color: '#64748B',
        marginBottom: 2,
    },
    inlineValue: {
        fontSize: 15,
        fontWeight: '600',
        color: '#0F172A',
    },
    editLink: {
        fontSize: 14,
        fontWeight: '600',
        color: '#1972ca',
    },
    secondaryFullBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        marginTop: 20,
        paddingVertical: 13,
        borderRadius: 12,
        backgroundColor: '#EFF6FF',
    },
    secondaryFullBtnText: {
        fontSize: 14,
        fontWeight: '600',
        color: '#1972ca',
    },
    inputLabel: {
        fontSize: 13,
        fontWeight: '600',
        color: '#334155',
        marginBottom: 6,
    },
    input: {
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 12,
        paddingHorizontal: 14,
        paddingVertical: 12,
        fontSize: 15,
        color: '#0F172A',
        backgroundColor: '#F8FAFC',
    },
    passwordWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 12,
        paddingHorizontal: 14,
        backgroundColor: '#F8FAFC',
    },
    passwordInput: {
        flex: 1,
        paddingVertical: 12,
        fontSize: 15,
        color: '#0F172A',
    },
    primaryBtn: {
        marginTop: 20,
        backgroundColor: '#1972ca',
        borderRadius: 12,
        paddingVertical: 14,
        alignItems: 'center',
    },
    primaryBtnText: {
        color: '#FFFFFF',
        fontSize: 15,
        fontWeight: '700',
    },
    historyCard: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 14,
        borderRadius: 14,
        backgroundColor: '#F8FAFC',
        marginBottom: 10,
    },
    historyDevice: {
        fontSize: 14,
        fontWeight: '600',
        color: '#0F172A',
    },
    historyMeta: {
        fontSize: 12,
        color: '#64748B',
        marginTop: 2,
    },
    currentBadge: {
        backgroundColor: '#DCFCE7',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 999,
    },
    currentBadgeText: {
        fontSize: 11,
        fontWeight: '700',
        color: '#16A34A',
    },
    warningText: {
        fontSize: 14,
        color: '#475569',
        lineHeight: 20,
        marginBottom: 14,
    },
    optionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 15,
        borderBottomWidth: 1,
        borderBottomColor: '#F1F5F9',
    },
    optionText: {
        fontSize: 16,
        fontWeight: '500',
        color: '#0F172A',
    },
    infoHeading: {
        fontSize: 16,
        fontWeight: '700',
        color: '#0F172A',
        marginBottom: 10,
    },
    infoParagraph: {
        fontSize: 14,
        color: '#475569',
        lineHeight: 21,
        marginBottom: 12,
    },
    aboutBrand: {
        fontSize: 22,
        fontWeight: '800',
        color: '#1972ca',
    },
    aboutVersion: {
        fontSize: 13,
        color: '#64748B',
        marginBottom: 12,
    },
});

export default SettingsScreen;
