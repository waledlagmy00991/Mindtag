import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  useFonts,
  Inter_400Regular, Inter_500Medium, Inter_600SemiBold,
  Inter_700Bold, Inter_800ExtraBold, Inter_900Black,
} from '@expo-google-fonts/inter';
import {
  Cairo_400Regular, Cairo_500Medium, Cairo_600SemiBold,
  Cairo_700Bold, Cairo_800ExtraBold, Cairo_900Black,
} from '@expo-google-fonts/cairo';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { RegistrationScreen } from './src/screens/RegistrationScreen';
import { ProfileSetupScreen } from './src/screens/ProfileSetupScreen';
import { ProfileSetupStep2Screen } from './src/screens/ProfileSetupStep2Screen';
import { ProfileSetupStep3Screen } from './src/screens/ProfileSetupStep3Screen';
import { LectureDetailsScreen } from './src/screens/LectureDetailsScreen';
import { FindCoursesScreen } from './src/screens/FindCoursesScreen';
import ScanQRScreen from './src/screens/ScanQRScreen';
import AnnouncementScreen from './src/screens/AnnouncementScreen';
import ScheduleLectureScreen from './src/screens/ScheduleLectureScreen';
import NotificationsScreen from './src/screens/NotificationsScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import PersonalInformationScreen from './src/screens/PersonalInformationScreen';
import NoConnectionScreen from './src/screens/NoConnectionScreen';
import SecurityPrivacyScreen from './src/screens/SecurityPrivacyScreen';
import WeeklyScheduleScreen from './src/screens/WeeklyScheduleScreen';
import AttendanceHistoryScreen from './src/screens/AttendanceHistoryScreen';
import SplashScreen from './src/screens/SplashScreen';
import LoginScreen from './src/screens/LoginScreen';
import ForgotPasswordScreen from './src/screens/ForgotPasswordScreen';
import LanguageSettingsScreen from './src/screens/LanguageSettingsScreen';
import AppearanceSettingsScreen from './src/screens/AppearanceSettingsScreen';
import CourseFolderScreen from './src/screens/CourseFolderScreen';
import LectureWorkspaceScreen from './src/screens/LectureWorkspaceScreen';
import SavedPostsScreen from './src/screens/SavedPostsScreen';
import AIChatScreen from './src/screens/AIChatScreen';
import PdfReaderScreen from './src/screens/PdfReaderScreen';
import BooksLibraryScreen from './src/screens/BooksLibraryScreen';
import type { ReaderRouteParams } from './src/reader/types';
import type { CampusPost } from './src/api/announcementsApi';
import { View, ActivityIndicator } from 'react-native';
import { Provider, useSelector } from 'react-redux';
import { store, RootState } from './src/store';
import { MainTabNavigator } from './src/navigation/MainTabNavigator';
import { PreferencesProvider, usePreferences } from './src/context/PreferencesContext';
import { loadSavedApiBaseUrl } from './src/api/client';
import { isUniversityAccount } from './src/utils/accountTier';

export type RootStackParamList = {
  Splash: undefined;
  Login: undefined;
  ForgotPassword: { initialEmail?: string } | undefined;
  Home: undefined;
  Registration: undefined;
  ProfileSetup: { registrationData: any };
  ProfileSetupStep2: { registrationData: any; academicData: any };
  ProfileSetupStep3: { registrationData: any; academicData: any; selectedCourses: string[] };
  LectureDetails: { lecture: any };
  CourseFolder: { courseId: string; courseName: string; courseCode: string };
  LectureWorkspace: { courseId: string; courseName: string; folderItem: any };
  Schedule: undefined;
  FindCourses: undefined;
  ScanQR: undefined;
  Announcement: { announcementId: string; post?: CampusPost } | undefined;
  SavedPosts: undefined;
  ScheduleLecture: undefined;
  Notifications: undefined;
  Profile: undefined;
  PersonalInformation: undefined;
  NoConnection: undefined;
  SecurityPrivacy: undefined;
  WeeklySchedule: undefined;
  AttendanceHistory: { filter?: string } | undefined;
  LanguageSettings: undefined;
  AppearanceSettings: undefined;
  AIChat: undefined;
  PdfReader: ReaderRouteParams;
  BooksLibrary: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

const RootNavigator = () => {
  const { isAuthenticated, user } = useSelector((state: RootState) => state.auth);
  const { isDark } = usePreferences();
  const isUniversity = isUniversityAccount(user);

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack.Navigator
        initialRouteName="Splash"
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="Splash" component={SplashScreen} />
        <Stack.Screen name="NoConnection" component={NoConnectionScreen} />

        {!isAuthenticated ? (
          <>
            <Stack.Screen name="Login" component={LoginScreen} />
            <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
            <Stack.Screen name="Registration" component={RegistrationScreen} />
            <Stack.Screen name="ProfileSetup" component={ProfileSetupScreen} />
            <Stack.Screen name="ProfileSetupStep2" component={ProfileSetupStep2Screen} />
            <Stack.Screen name="ProfileSetupStep3" component={ProfileSetupStep3Screen} />
          </>
        ) : (
          <>
            {isUniversity && user?.role === 'Student' && !user?.isProfileComplete ? (
              <>
                <Stack.Screen name="ProfileSetup" component={ProfileSetupScreen} />
                <Stack.Screen name="ProfileSetupStep2" component={ProfileSetupStep2Screen} />
                <Stack.Screen name="ProfileSetupStep3" component={ProfileSetupStep3Screen} />
              </>
            ) : (
              <>
                <Stack.Screen name="Home" component={MainTabNavigator} />
                {isUniversity && (
                  <>
                    <Stack.Screen name="CourseFolder" component={CourseFolderScreen} />
                    <Stack.Screen name="LectureWorkspace" component={LectureWorkspaceScreen} />
                    <Stack.Screen name="LectureDetails" component={LectureDetailsScreen} />
                    <Stack.Screen name="FindCourses" component={FindCoursesScreen} />
                    <Stack.Screen name="ScanQR" component={ScanQRScreen} options={{ presentation: 'modal' }} />
                    <Stack.Screen name="Announcement" component={AnnouncementScreen} />
                    <Stack.Screen name="SavedPosts" component={SavedPostsScreen} />
                    <Stack.Screen name="AttendanceHistory" component={AttendanceHistoryScreen} />
                    <Stack.Screen name="PdfReader" component={PdfReaderScreen} />
                    <Stack.Screen name="BooksLibrary" component={BooksLibraryScreen} />
                  </>
                )}
                <Stack.Screen name="ScheduleLecture" component={ScheduleLectureScreen} options={{ presentation: 'modal' }} />
                <Stack.Screen
                  name="Notifications"
                  component={NotificationsScreen}
                  options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
                />
                <Stack.Screen name="Profile" component={ProfileScreen} />
                <Stack.Screen name="WeeklySchedule" component={WeeklyScheduleScreen} />
                <Stack.Screen name="PersonalInformation" component={PersonalInformationScreen} />
                <Stack.Screen name="SecurityPrivacy" component={SecurityPrivacyScreen} />
                <Stack.Screen name="LanguageSettings" component={LanguageSettingsScreen} />
                <Stack.Screen name="AppearanceSettings" component={AppearanceSettingsScreen} />
                <Stack.Screen
                  name="AIChat"
                  component={AIChatScreen}
                  options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
                />
              </>
            )}
          </>
        )}
      </Stack.Navigator>
    </>
  );
};

export default function App() {
  const [apiUrlReady, setApiUrlReady] = React.useState(false);

  React.useEffect(() => {
    loadSavedApiBaseUrl().finally(() => setApiUrlReady(true));
  }, []);

  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
    Inter_900Black,
    Cairo_400Regular,
    Cairo_500Medium,
    Cairo_600SemiBold,
    Cairo_700Bold,
    Cairo_800ExtraBold,
    Cairo_900Black,
  });

  if (!fontsLoaded || !apiUrlReady) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#09090B' }}>
        <ActivityIndicator size="large" color="#F4F4F5" />
      </View>
    );
  }

  return (
    <Provider store={store}>
      <PreferencesProvider>
        <SafeAreaProvider>
          <NavigationContainer>
            <RootNavigator />
          </NavigationContainer>
        </SafeAreaProvider>
      </PreferencesProvider>
    </Provider>
  );
}
