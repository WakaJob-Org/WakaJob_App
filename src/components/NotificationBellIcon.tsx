import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNotifications } from '../context/NotificationContext';

interface Props {
    color?: string;
    size?: number;
    // Colour of the ring around the badge - match the surface behind the bell.
    ringColor?: string;
}

// The bell icon with a red badge showing the number of unread notifications.
// Wrap it in your own touchable; the badge hides itself at zero.
const NotificationBellIcon: React.FC<Props> = ({ color = '#1972ca', size = 24, ringColor = '#FFFFFF' }) => {
    const { unreadCount } = useNotifications();
    const label = unreadCount > 99 ? '99+' : String(unreadCount);

    return (
        <View>
            <Ionicons name="notifications-outline" size={size} color={color} />
            {unreadCount > 0 && (
                <View style={[styles.badge, { borderColor: ringColor }]}>
                    <Text style={styles.badgeText}>{label}</Text>
                </View>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    badge: {
        position: 'absolute',
        top: -6,
        right: -8,
        minWidth: 18,
        height: 18,
        borderRadius: 9,
        paddingHorizontal: 4,
        backgroundColor: '#EF4444',
        borderWidth: 1.5,
        justifyContent: 'center',
        alignItems: 'center',
    },
    badgeText: {
        color: '#FFFFFF',
        fontSize: 10,
        fontWeight: '800',
        lineHeight: 12,
    },
});

export default NotificationBellIcon;
