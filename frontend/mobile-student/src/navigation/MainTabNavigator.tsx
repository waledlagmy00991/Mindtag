import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, TouchableOpacity, View, Text } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Megaphone, FolderOpen, Calendar, User, Bot, Sparkles } from 'lucide-react-native';
import { useSelector } from 'react-redux';
import CampusFeedScreen from '../screens/CampusFeedScreen';
import CoursesHubScreen from '../screens/CoursesHubScreen';
import PersonalHomeScreen from '../screens/PersonalHomeScreen';
import WeeklyScheduleScreen from '../screens/WeeklyScheduleScreen';
import ProfileScreen from '../screens/ProfileScreen';
import { usePreferences } from '../context/PreferencesContext';
import { RootStackParamList } from '../../App';
import { RootState } from '../store';
import { isUniversityAccount } from '../utils/accountTier';

const Tab = createBottomTabNavigator();

const AnimatedTabIcon = ({
  focused,
  color,
  size,
  Icon,
  activeBg,
}: {
  focused: boolean;
  color: string;
  size: number;
  Icon: React.ComponentType<{ size: number; color: string; strokeWidth?: number }>;
  activeBg: string;
}) => {
  const scale = useRef(new Animated.Value(focused ? 1.06 : 1)).current;

  useEffect(() => {
    Animated.spring(scale, {
      toValue: focused ? 1.06 : 1,
      friction: 7,
      tension: 120,
      useNativeDriver: true,
    }).start();
  }, [focused]);

  return (
    <Animated.View
      style={[
        styles.iconPill,
        focused && { backgroundColor: activeBg },
        { transform: [{ scale }] },
      ]}
    >
      <Icon size={size} color={color} strokeWidth={focused ? 2.2 : 1.8} />
    </Animated.View>
  );
};

export const MainTabNavigator = () => {
  const { colors, fonts, t, isRtl } = usePreferences();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const user = useSelector((state: RootState) => state.auth.user);
  const isUniversity = isUniversityAccount(user);
  const bottomPad = Math.max(insets.bottom, 10);
  const fabScale = useRef(new Animated.Value(1)).current;

  const handleFabPress = () => {
    Animated.sequence([
      Animated.spring(fabScale, { toValue: 0.92, friction: 6, useNativeDriver: true }),
      Animated.spring(fabScale, { toValue: 1, friction: 6, useNativeDriver: true }),
    ]).start();
    navigation.navigate('AIChat');
  };

  return (
    <View style={{ flex: 1 }}>
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textPlaceholder,
          tabBarStyle: {
            backgroundColor: colors.tabBarBg,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: colors.border,
            height: 58 + bottomPad,
            paddingBottom: bottomPad,
            paddingTop: 8,
            elevation: 0,
          },
          tabBarLabelStyle: {
            fontFamily: fonts.semiBold,
            fontSize: 11,
            marginTop: 2,
          },
        }}
      >
        {isUniversity ? (
          <>
            <Tab.Screen
              name="HomeTab"
              component={CampusFeedScreen}
              options={{
                tabBarLabel: t.tabs.home,
                tabBarIcon: ({ color, size, focused }) => (
                  <AnimatedTabIcon
                    focused={focused}
                    color={color}
                    size={size - 2}
                    Icon={Megaphone}
                    activeBg={colors.transparentCyan}
                  />
                ),
              }}
            />
            <Tab.Screen
              name="CoursesTab"
              component={CoursesHubScreen}
              options={{
                tabBarLabel: t.tabs.courses,
                tabBarIcon: ({ color, size, focused }) => (
                  <AnimatedTabIcon
                    focused={focused}
                    color={color}
                    size={size - 2}
                    Icon={FolderOpen}
                    activeBg={colors.transparentCyan}
                  />
                ),
              }}
            />
          </>
        ) : (
          <Tab.Screen
            name="PersonalHomeTab"
            component={PersonalHomeScreen}
            options={{
              tabBarLabel: isRtl ? 'مساحتي' : 'My Space',
              tabBarIcon: ({ color, size, focused }) => (
                <AnimatedTabIcon
                  focused={focused}
                  color={color}
                  size={size - 2}
                  Icon={Sparkles}
                  activeBg={colors.transparentCyan}
                />
              ),
            }}
          />
        )}
        <Tab.Screen
          name="ScheduleTab"
          component={WeeklyScheduleScreen}
          options={{
            tabBarLabel: isUniversity ? t.tabs.schedule : (isRtl ? 'جدولي' : 'Schedule'),
            tabBarIcon: ({ color, size, focused }) => (
              <AnimatedTabIcon
                focused={focused}
                color={color}
                size={size - 2}
                Icon={Calendar}
                activeBg={colors.transparentCyan}
              />
            ),
          }}
        />
        <Tab.Screen
          name="ProfileTab"
          component={ProfileScreen}
          options={{
            tabBarLabel: t.tabs.profile,
            tabBarIcon: ({ color, size, focused }) => (
              <AnimatedTabIcon
                focused={focused}
                color={color}
                size={size - 2}
                Icon={User}
                activeBg={colors.transparentCyan}
              />
            ),
          }}
        />
      </Tab.Navigator>

      {/* Floating Academic Chatbot Button (Demo UI) */}
      <Animated.View
        style={[
          styles.fabWrap,
          {
            bottom: 58 + bottomPad + 14,
            right: isRtl ? undefined : 18,
            left: isRtl ? 18 : undefined,
            transform: [{ scale: fabScale }],
          },
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={handleFabPress}
          style={[
            styles.fabBtn,
            {
              backgroundColor: colors.primary,
              borderColor: colors.border,
              flexDirection: isRtl ? 'row-reverse' : 'row',
            },
          ]}
        >
          <Bot size={20} color={colors.buttonText} strokeWidth={2.2} />
          <Text style={{ color: colors.buttonText, fontFamily: fonts.bold, fontSize: 12.5 }}>
            {isRtl ? 'المساعد' : 'AI'}
          </Text>
          <View style={[styles.fabDot, { backgroundColor: colors.success, borderColor: colors.primary }]} />
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  iconPill: {
    width: 44,
    height: 30,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fabWrap: {
    position: 'absolute',
    zIndex: 50,
  },
  fabBtn: {
    height: 46,
    paddingHorizontal: 15,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 12,
    elevation: 7,
  },
  fabDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
});
