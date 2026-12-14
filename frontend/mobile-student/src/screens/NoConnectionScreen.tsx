import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WifiOff, RefreshCcw } from 'lucide-react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../App';
import { usePreferences } from '../context/PreferencesContext';

type NoConnectionScreenNavigationProp = NativeStackNavigationProp<RootStackParamList, 'NoConnection'>;

interface Props {
  navigation: NoConnectionScreenNavigationProp;
}

export default function NoConnectionScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { colors, fonts, isRtl } = usePreferences();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.background,
          paddingTop: Math.max(insets.top, 24),
          paddingBottom: Math.max(insets.bottom, 28),
        },
      ]}
    >
      <View />

      <View style={styles.content}>
        <View style={[styles.iconBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <WifiOff size={34} color={colors.textMuted} strokeWidth={1.6} />
        </View>

        <View style={styles.textSection}>
          <Text style={[styles.title, { color: colors.textDefault, fontFamily: fonts.extraBold }]}>
            {isRtl ? 'مفيش اتصال بالإنترنت' : 'No Connection'}
          </Text>
          <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.regular }]}>
            {isRtl
              ? 'تأكد من اتصالك بالواي فاي أو الشبكة وحاول تاني.'
              : 'Check your internet connection to sync live updates with Mindtag.'}
          </Text>
        </View>

        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => navigation.goBack()}
          style={[styles.retryButton, { backgroundColor: colors.primary }]}
        >
          <RefreshCcw size={16} color={colors.buttonText} />
          <Text style={{ color: colors.buttonText, fontFamily: fonts.bold, fontSize: 14 }}>
            {isRtl ? 'إعادة المحاولة' : 'Try Again'}
          </Text>
        </TouchableOpacity>
      </View>

      <Text style={{ color: colors.textPlaceholder, fontFamily: fonts.medium, fontSize: 12 }}>
        Mindtag · {isRtl ? 'وضع أوفلاين مدعوم' : 'Offline Cache Ready'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  content: {
    width: '100%',
    alignItems: 'center',
    gap: 20,
  },
  iconBox: {
    width: 76,
    height: 76,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textSection: {
    alignItems: 'center',
    gap: 8,
  },
  title: { fontSize: 22, textAlign: 'center' },
  subtitle: { fontSize: 13.5, textAlign: 'center', lineHeight: 20, maxWidth: 280 },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 24,
    height: 46,
    borderRadius: 12,
    marginTop: 6,
  },
});
