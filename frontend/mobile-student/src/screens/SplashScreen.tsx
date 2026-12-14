import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useDispatch } from 'react-redux';
import { setCredentials, logout } from '../store/authSlice';
import { authApi } from '../api/authApi';
import { COLORS, FONTS } from '../theme/theme';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../App';
import { Logo } from '../assets/Logo';

import { usePreferences } from '../context/PreferencesContext';
import { isUniversityAccount } from '../utils/accountTier';

interface Props {
  navigation: NativeStackNavigationProp<RootStackParamList, 'Splash'>;
}

export default function SplashScreen({ navigation }: Props) {
  const dispatch = useDispatch();
  const { colors, fonts } = usePreferences();
  const [showReset, setShowReset] = useState(false);

  useEffect(() => {
    // Show a reset button if it takes too long (8s)
    const resetTimer = setTimeout(() => {
      setShowReset(true);
    }, 8000);

    const checkAuth = async () => {
      console.log('SplashScreen: Starting checkAuth...');
      const timeout = setTimeout(() => {
        console.log('SplashScreen: Timeout reached, clearing session and forcing Login.');
        dispatch(logout());
        navigation.replace('Login');
      }, 10000);

      try {
        const accessToken = await SecureStore.getItemAsync('accessToken');
        const refreshToken = await SecureStore.getItemAsync('refreshToken');
        
        console.log('SplashScreen: Tokens retrieved:', { 
          hasAccess: !!accessToken, 
          hasRefresh: !!refreshToken 
        });

        if (!accessToken) {
          console.log('SplashScreen: No access token, skipping auth check.');
          clearTimeout(timeout);
          navigation.replace('Login');
          return;
        }

        console.log('SplashScreen: Verifying token with /users/me...');
        const response = await authApi.getMe();
        const userData = response.data;
        console.log('SplashScreen: Auto-login success for:', userData.email);

        clearTimeout(timeout);
        
        // Personal accounts skip university ProfileSetup completely and enter Personal Mode directly.
        const isUniversity = isUniversityAccount(userData);
        const isProfileComplete = !isUniversity
          ? true
          : userData.role === 'Student'
            ? !!userData.studentId
            : true;

        console.log('SplashScreen: isUniversity =', isUniversity, 'isProfileComplete =', isProfileComplete);

        // Dispatch credentials — React Navigation's conditional rendering in App.tsx 
        // will automatically show the correct screen based on isAuthenticated + isProfileComplete
        dispatch(setCredentials({ 
          user: { ...userData, isProfileComplete }, 
          accessToken: accessToken as string, 
          refreshToken: refreshToken as string 
        }));
        
        // Wait for React Navigation to re-render with the new auth state,
        // THEN navigate. Without this delay, the screen doesn't exist yet.
        setTimeout(() => {
          if (isProfileComplete) {
            navigation.replace('Home');
          } else {
            navigation.replace('ProfileSetup', {
              registrationData: {
                email: userData.email || '',
                fullName: userData.fullName || '',
              }
            });
          }
        }, 200);
      } catch (err: any) {
        clearTimeout(timeout);
        console.log('SplashScreen: Auto-login failed:', err?.message || err);
        await Promise.all([
          SecureStore.deleteItemAsync('accessToken').catch(() => undefined),
          SecureStore.deleteItemAsync('refreshToken').catch(() => undefined),
        ]);
        dispatch(logout());
        navigation.replace('Login');
      }
    };

    checkAuth();
    return () => {
      clearTimeout(resetTimer);
    };
  }, [navigation, dispatch]);

  const handleManualReset = async () => {
    try {
      await SecureStore.deleteItemAsync('accessToken');
      await SecureStore.deleteItemAsync('refreshToken');
      dispatch(logout());
      navigation.replace('Login');
    } catch (err) {
      navigation.replace('Login');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.logoContainer}>
        <View style={[styles.brandMark, { backgroundColor: colors.primary }]}>
          <Text style={{ color: colors.buttonText, fontFamily: fonts.black, fontSize: 28 }}>M</Text>
        </View>
        <Text style={[styles.appName, { color: colors.textDefault, fontFamily: fonts.extraBold }]}>Mindtag</Text>
        <Text style={[styles.tagline, { color: colors.textMuted, fontFamily: fonts.regular }]}>Academic Workspace</Text>
      </View>

      <View style={styles.footer}>
        <ActivityIndicator color={colors.primary} size="small" />
        {showReset && (
          <TouchableOpacity
            style={[styles.resetBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={handleManualReset}
          >
            <Text style={[styles.resetText, { color: colors.textDefault, fontFamily: fonts.bold }]}>Reset Session</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoContainer: {
    alignItems: 'center',
  },
  brandMark: {
    width: 60,
    height: 60,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appName: {
    fontSize: 28,
    marginTop: 16,
    letterSpacing: -0.5,
  },
  tagline: {
    fontSize: 14,
    marginTop: 6,
  },
  footer: {
    position: 'absolute',
    bottom: 50,
    alignItems: 'center',
    gap: 16,
  },
  resetBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  resetText: {
    fontSize: 12,
  }
});
