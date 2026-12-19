import React, { useState } from 'react';
import {
    StyleSheet,
    View,
    Text,
    TouchableOpacity,
    Modal,
    Dimensions,
    ActivityIndicator,
} from 'react-native';
import { POPUP_BACKDROP, popupModalProps } from '../theme/popup';
import { Button } from '@/components/ui/button';
import { Text as UiText } from '@/components/ui/text';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInUp } from 'react-native-reanimated';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

interface ApplyModalProps {
    visible: boolean;
    onClose: () => void;
    onApply: (data: { application_type: 'professional' | 'apprentice' }) => Promise<void>;
    jobTitle: string;
    initialApplicationType?: 'professional' | 'apprentice';
}

const ApplyModal: React.FC<ApplyModalProps> = ({
    visible,
    onClose,
    onApply,
    jobTitle,
    initialApplicationType = 'professional',
}) => {
    const [appType, setAppType] = useState<'professional' | 'apprentice'>(initialApplicationType);
    const [loading, setLoading] = useState(false);

    React.useEffect(() => {
        if (visible) {
            setAppType(initialApplicationType);
        }
    }, [visible, initialApplicationType]);

    const handleSubmit = async () => {
        setLoading(true);
        try {
            await onApply({ application_type: appType });
            onClose();
        } catch (error) {
            // Error handling is managed by the parent
        } finally {
            setLoading(false);
        }
    };

    return (
        <Modal
            visible={visible}
            {...popupModalProps}
            navigationBarTranslucent
            animationType="fade"
            onRequestClose={onClose}
        >
            <View style={styles.modalBg}>
                <TouchableOpacity
                    style={styles.backdrop}
                    activeOpacity={1}
                    onPress={onClose}
                />

                <Animated.View
                    entering={FadeInUp.springify()}
                    style={styles.modalContent}
                >
                    <View style={styles.header}>
                        <Text style={styles.title}>Apply for Position</Text>
                        <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                            <Ionicons name="close" size={24} color="#64748B" />
                        </TouchableOpacity>
                    </View>

                    <View style={styles.body}>
                        <Text style={styles.jobName} numberOfLines={1}>{jobTitle}</Text>

                        <Text style={styles.label}>Application Type</Text>
                        <View style={styles.toggleRow}>
                            <Button
                                variant={appType === 'professional' ? 'default' : 'outline'}
                                className="h-12 flex-1 rounded-xl"
                                onPress={() => setAppType('professional')}
                            >
                                <Ionicons
                                    name="hammer-outline"
                                    size={20}
                                    color={appType === 'professional' ? '#FFF' : '#64748B'}
                                />
                                <UiText className="font-semibold">Professional</UiText>
                            </Button>

                            <Button
                                variant={appType === 'apprentice' ? 'default' : 'outline'}
                                className="h-12 flex-1 rounded-xl"
                                onPress={() => setAppType('apprentice')}
                            >
                                <Ionicons
                                    name="school-outline"
                                    size={20}
                                    color={appType === 'apprentice' ? '#FFF' : '#64748B'}
                                />
                                <UiText className="font-semibold">Apprentice</UiText>
                            </Button>
                        </View>

                        <Button
                            size="lg"
                            className="h-14 rounded-2xl"
                            onPress={handleSubmit}
                            disabled={loading}
                        >
                            {loading ? (
                                <ActivityIndicator color="#FFF" />
                            ) : (
                                <>
                                    <UiText className="text-base font-bold">Submit Application</UiText>
                                    <Ionicons name="send" size={18} color="#FFF" />
                                </>
                            )}
                        </Button>
                    </View>
                </Animated.View>
            </View>
        </Modal>
    );
};

const styles = StyleSheet.create({
    modalBg: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    backdrop: {
        ...StyleSheet.absoluteFill,
        backgroundColor: POPUP_BACKDROP,
    },
    // No shadow/elevation: they render differently on iOS vs Android.
    modalContent: {
        width: SCREEN_WIDTH * 0.9,
        backgroundColor: '#FFFFFF',
        borderRadius: 24,
        overflow: 'hidden',
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingTop: 20,
        paddingBottom: 15,
        borderBottomWidth: 1,
        borderBottomColor: '#F1F5F9',
    },
    title: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#1E293B',
    },
    closeBtn: {
        padding: 4,
    },
    body: {
        padding: 20,
    },
    jobName: {
        fontSize: 14,
        color: '#64748B',
        marginBottom: 20,
        fontWeight: '500',
    },
    label: {
        fontSize: 14,
        fontWeight: '700',
        color: '#334155',
        marginBottom: 10,
    },
    toggleRow: {
        flexDirection: 'row',
        gap: 12,
        marginBottom: 20,
    },
    toggleBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        height: 48,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        backgroundColor: '#F8FAFC',
        gap: 8,
    },
    toggleBtnActive: {
        backgroundColor: '#1972ca',
        borderColor: '#1972ca',
    },
    toggleText: {
        fontSize: 14,
        fontWeight: '600',
        color: '#64748B',
    },
    toggleTextActive: {
        color: '#FFFFFF',
    },
    submitBtn: {
        backgroundColor: '#1972ca',
        height: 56,
        borderRadius: 16,
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        shadowColor: '#1972ca',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 10,
        elevation: 5,
    },
    submitBtnDisabled: {
        opacity: 0.7,
    },
    submitBtnText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: 'bold',
    },
});

export default ApplyModal;
