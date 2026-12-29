
import React, { useRef, useState, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Image,
  FlatList,
  TouchableOpacity,
  Dimensions,
  ListRenderItemInfo,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StackNavigationProp } from '@react-navigation/stack';
import { AppStackParamList } from '../../navigation/types';
import { markOnboardingSeen } from '../../utils/onboardingStorage';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const PRIMARY_BLUE = '#1972ca';
const LIGHT_BUTTON = '#CFE0FF';

type OnboardingNavigationProp = StackNavigationProp<AppStackParamList, 'Onboarding'>;

interface Slide {
  key: string;
  title: string;
  icon: any;
}

// TODO: to replace with original assets icons when they are available
const SLIDES: Slide[] = [
  {
    key: 'work',
    title: 'Work',
    icon: require('../../../assets/icon-mark.png'),
  },
  {
    key: 'employ',
    title: 'Employ',
    icon: require('../../../assets/icon-mark.png'),
  },
  {
    key: 'connect',
    title: 'Connect',
    icon: require('../../../assets/icon-mark.png'),
  },
];

const OnboardingScreen = ({
  navigation,
}: {
  navigation: OnboardingNavigationProp;
}) => {
  const insets = useSafeAreaInsets();
  const flatListRef = useRef<FlatList<Slide>>(null);
  const [currentIndex, setCurrentIndex] = useState(0);

  const isLast = currentIndex === SLIDES.length - 1;
  const canGoBack = currentIndex > 0;

  const goToIndex = useCallback(
    (index: number) => {
      if (index < 0 || index >= SLIDES.length) return;
      flatListRef.current?.scrollToIndex({ index, animated: true });
      setCurrentIndex(index);
    },
    []
  );

  const handleNext = useCallback(() => {
    if (isLast) {
      finishOnboarding();
    } else {
      goToIndex(currentIndex + 1);
    }
  }, [currentIndex, isLast, goToIndex]);

  const handleBack = useCallback(() => {
    if (canGoBack) goToIndex(currentIndex - 1);
  }, [canGoBack, currentIndex, goToIndex]);

  const finishOnboarding = useCallback(async () => {
    await markOnboardingSeen();
    navigation.reset({ index: 0, routes: [{ name: 'MainTabs' }] });
  }, [navigation]);

  const onMomentumScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const index = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
      setCurrentIndex(index);
    },
    []
  );

  const renderSlide = useCallback(({ item }: ListRenderItemInfo<Slide>) => {
    return (
      <View style={[styles.slide, { width: SCREEN_WIDTH }]}>
        <View style={styles.centerContent}>
          <Image source={item.icon} style={styles.icon} resizeMode="contain" />
          <Text style={styles.title}>{item.title}</Text>
        </View>
      </View>
    );
  }, []);

  const getItemLayout = useCallback(
    (_: any, index: number) => ({
      length: SCREEN_WIDTH,
      offset: SCREEN_WIDTH * index,
      index,
    }),
    []
  );

  return (
    <View style={[styles.container, { paddingBottom: insets.bottom + 24 }]}>
      <FlatList
        ref={flatListRef}
        data={SLIDES}
        renderItem={renderSlide}
        keyExtractor={(item) => item.key}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        bounces={false}
        onMomentumScrollEnd={onMomentumScrollEnd}
        getItemLayout={getItemLayout}
      />

      {/* Bottom controls */}
      <View style={styles.footer}>
        {/* Buttons row */}
        <View style={styles.buttonRow}>
          {canGoBack ? (
            <TouchableOpacity
              style={[styles.button, styles.backButton]}
              onPress={handleBack}
              activeOpacity={0.8}
            >
              <Text style={styles.backButtonText}>Back</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.buttonSpacer} />
          )}

          <TouchableOpacity
            style={[styles.button, styles.nextButton]}
            onPress={handleNext}
            activeOpacity={0.8}
          >
            <Text style={styles.nextButtonText}>
              {isLast ? 'Get Started>>>' : 'Next'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Pagination dots */}
        <View style={styles.dotsRow}>
          {SLIDES.map((_, i) => (
            <View
              key={i}
              style={[
                styles.dot,
                i === currentIndex ? styles.dotActive : styles.dotInactive,
              ]}
            />
          ))}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: PRIMARY_BLUE,
  },
  slide: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  centerContent: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 80, // lift slightly above footer
  },
  icon: {
    width: 120,
    height: 120,
    marginBottom: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    fontStyle: 'italic',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  footer: {
    paddingHorizontal: 24,
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  button: {
    height: 48,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonSpacer: {
    width: 110,
  },
  backButton: {
    width: 110,
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  backButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  nextButton: {
    flex: 1,
    marginLeft: 12,
    backgroundColor: LIGHT_BUTTON,
  },
  nextButtonText: {
    color: PRIMARY_BLUE,
    fontSize: 15,
    fontWeight: '700',
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  dot: {
    height: 6,
    borderRadius: 3,
    marginHorizontal: 4,
  },
  dotActive: {
    width: 22,
    backgroundColor: '#FFFFFF',
  },
  dotInactive: {
    width: 6,
    backgroundColor: 'rgba(255,255,255,0.5)',
  },
});

export default OnboardingScreen;