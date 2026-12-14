import React from 'react';
import { TouchableOpacity, View, Text, StyleSheet, Linking } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { ExternalLink, Globe, Video, FileSpreadsheet, FileText } from 'lucide-react-native';
import { usePreferences } from '../context/PreferencesContext';

export interface BrandMeta {
  platform: string;
  accentColor: string;
  bgTint: string;
  borderTint: string;
  iconKey: 'whatsapp' | 'youtube' | 'drive' | 'forms' | 'telegram' | 'zoom' | 'meet' | 'teams' | 'github' | 'facebook' | 'pdf' | 'web';
}

export function detectLinkBrand(rawUrl: string): BrandMeta {
  let host = '';
  let lowerPath = '';
  try {
    const match = rawUrl.match(/^https?:\/\/([^/?#]+)([^?#]*)/i);
    if (match) {
      host = match[1].toLowerCase().replace(/^www\./, '');
      lowerPath = (match[2] || '').toLowerCase();
    } else {
      host = rawUrl.toLowerCase();
    }
  } catch {
    host = rawUrl.toLowerCase();
  }

  if (host.includes('whatsapp.com') || host === 'wa.me') {
    return {
      platform: 'WhatsApp',
      accentColor: '#25D366',
      bgTint: 'rgba(37, 211, 102, 0.13)',
      borderTint: 'rgba(37, 211, 102, 0.38)',
      iconKey: 'whatsapp',
    };
  }
  if (host.includes('youtube.com') || host === 'youtu.be') {
    return {
      platform: 'YouTube',
      accentColor: '#FF0000',
      bgTint: 'rgba(255, 0, 0, 0.11)',
      borderTint: 'rgba(255, 0, 0, 0.34)',
      iconKey: 'youtube',
    };
  }
  if (host === 'forms.gle' || (host.includes('docs.google.com') && lowerPath.includes('/forms'))) {
    return {
      platform: 'Google Forms',
      accentColor: '#7248B9',
      bgTint: 'rgba(114, 72, 185, 0.13)',
      borderTint: 'rgba(114, 72, 185, 0.36)',
      iconKey: 'forms',
    };
  }
  if (host.includes('drive.google.com') || host.includes('docs.google.com')) {
    return {
      platform: 'Google Drive',
      accentColor: '#0F9D58',
      bgTint: 'rgba(15, 157, 88, 0.13)',
      borderTint: 'rgba(15, 157, 88, 0.36)',
      iconKey: 'drive',
    };
  }
  if (host === 't.me' || host.includes('telegram.')) {
    return {
      platform: 'Telegram',
      accentColor: '#229ED9',
      bgTint: 'rgba(34, 158, 217, 0.13)',
      borderTint: 'rgba(34, 158, 217, 0.36)',
      iconKey: 'telegram',
    };
  }
  if (host.includes('zoom.us')) {
    return {
      platform: 'Zoom',
      accentColor: '#2D8CFF',
      bgTint: 'rgba(45, 140, 255, 0.13)',
      borderTint: 'rgba(45, 140, 255, 0.36)',
      iconKey: 'zoom',
    };
  }
  if (host.includes('meet.google.com')) {
    return {
      platform: 'Google Meet',
      accentColor: '#00897B',
      bgTint: 'rgba(0, 137, 123, 0.13)',
      borderTint: 'rgba(0, 137, 123, 0.36)',
      iconKey: 'meet',
    };
  }
  if (host.includes('teams.microsoft.com')) {
    return {
      platform: 'MS Teams',
      accentColor: '#6264A7',
      bgTint: 'rgba(98, 100, 167, 0.13)',
      borderTint: 'rgba(98, 100, 167, 0.36)',
      iconKey: 'teams',
    };
  }
  if (host.includes('github.com')) {
    return {
      platform: 'GitHub',
      accentColor: '#6366F1',
      bgTint: 'rgba(99, 102, 241, 0.13)',
      borderTint: 'rgba(99, 102, 241, 0.36)',
      iconKey: 'github',
    };
  }
  if (host.includes('facebook.com') || host === 'fb.com') {
    return {
      platform: 'Facebook',
      accentColor: '#1877F2',
      bgTint: 'rgba(24, 119, 242, 0.13)',
      borderTint: 'rgba(24, 119, 242, 0.36)',
      iconKey: 'facebook',
    };
  }
  if (lowerPath.endsWith('.pdf')) {
    return {
      platform: 'PDF',
      accentColor: '#E11D48',
      bgTint: 'rgba(225, 29, 72, 0.12)',
      borderTint: 'rgba(225, 29, 72, 0.34)',
      iconKey: 'pdf',
    };
  }

  return {
    platform: host || 'Web Link',
    accentColor: '#4F46E5',
    bgTint: 'rgba(79, 70, 229, 0.10)',
    borderTint: 'rgba(79, 70, 229, 0.28)',
    iconKey: 'web',
  };
}

const BrandLogoGlyph = ({ iconKey }: { iconKey: BrandMeta['iconKey'] }) => {
  switch (iconKey) {
    case 'whatsapp':
      return (
        <Svg width={18} height={18} viewBox="0 0 24 24">
          <Path
            fill="#FFFFFF"
            d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.8 14.12c-.24.68-1.41 1.3-1.95 1.38-.52.08-1.18.11-1.91-.12-.44-.14-1-.33-1.72-.64-3.03-1.31-5-4.37-5.15-4.57-.15-.2-1.23-1.64-1.23-3.13 0-1.49.78-2.22 1.06-2.52.28-.3.6-.38.8-.38h.58c.18 0 .43-.07.67.51.24.59.82 2.02.9 2.17.07.15.12.33.02.53-.1.2-.15.33-.3.5-.15.18-.32.39-.45.53-.15.15-.31.32-.13.62.18.3.78 1.29 1.68 2.09 1.15 1.03 2.13 1.35 2.43 1.5.3.15.48.13.66-.08.18-.2.75-.88.95-1.18.2-.3.4-.25.67-.15.28.1 1.75.83 2.05.98.3.15.5.22.58.35.07.12.07.72-.17 1.4z"
          />
        </Svg>
      );
    case 'youtube':
      return (
        <Svg width={18} height={18} viewBox="0 0 24 24">
          <Path
            fill="#FFFFFF"
            d="M23.5 6.2a3.01 3.01 0 0 0-2.12-2.13C19.5 3.56 12 3.56 12 3.56s-7.5 0-9.38.51A3.01 3.01 0 0 0 .5 6.2C0 8.09 0 12 0 12s0 3.91.5 5.8a3.01 3.01 0 0 0 2.12 2.13c1.88.51 9.38.51 9.38.51s7.5 0 9.38-.51a3.01 3.01 0 0 0 2.12-2.13c.5-1.89.5-5.8.5-5.8s0-3.91-.5-5.8zM9.6 15.6V8.4l6.25 3.6-6.25 3.6z"
          />
        </Svg>
      );
    case 'drive':
      return (
        <Svg width={17} height={17} viewBox="0 0 24 24">
          <Path
            fill="#FFFFFF"
            d="M7.71 3.5L1.15 15l3.43 5.95L11.14 9.45 7.71 3.5zm8.58 0H9.43l6.56 11.37h6.86L16.29 3.5zm-4.96 12.6L7.9 21.95h13.14l3.43-5.85H11.33z"
          />
        </Svg>
      );
    case 'telegram':
      return (
        <Svg width={17} height={17} viewBox="0 0 24 24">
          <Path
            fill="#FFFFFF"
            d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z"
          />
        </Svg>
      );
    case 'github':
      return (
        <Svg width={17} height={17} viewBox="0 0 24 24">
          <Path
            fill="#FFFFFF"
            d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55 0-.27-.01-1.18-.01-2.14-2.89.53-3.64-.71-3.87-1.36-.13-.33-.69-1.36-1.18-1.63-.4-.22-.98-.76-.01-.77.91-.02 1.56.84 1.78 1.19 1.04 1.75 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.56-.29-5.25-1.28-5.25-5.7 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.47.11-3.06 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.79 0c2.21-1.5 3.18-1.18 3.18-1.18.63 1.59.23 2.77.11 3.06.74.81 1.19 1.84 1.19 3.1 0 4.43-2.7 5.41-5.27 5.69.42.36.78 1.06.78 2.15 0 1.55-.01 2.8-.01 3.18 0 .31.21.66.79.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"
          />
        </Svg>
      );
    case 'facebook':
      return (
        <Svg width={17} height={17} viewBox="0 0 24 24">
          <Path
            fill="#FFFFFF"
            d="M22.68 0H1.32C.59 0 0 .59 0 1.32v21.36C0 23.41.59 24 1.32 24H12.8v-9.29H9.69v-3.62h3.11V8.41c0-3.1 1.89-4.79 4.66-4.79 1.32 0 2.46.1 2.79.14v3.24h-1.92c-1.5 0-1.79.71-1.79 1.76v2.31h3.59l-.47 3.62h-3.12V24h6.11c.73 0 1.32-.59 1.32-1.32V1.32C24 .59 23.41 0 22.68 0z"
          />
        </Svg>
      );
    case 'forms':
      return <FileSpreadsheet size={16} color="#FFFFFF" />;
    case 'zoom':
    case 'meet':
    case 'teams':
      return <Video size={16} color="#FFFFFF" />;
    case 'pdf':
      return <FileText size={16} color="#FFFFFF" />;
    default:
      return <Globe size={16} color="#FFFFFF" />;
  }
};

export const BrandedLinkButton: React.FC<{ url: string; label?: string | null }> = ({ url, label }) => {
  const { colors, fonts, isRtl } = usePreferences();
  const brand = detectLinkBrand(url);

  const openSafeUrl = async () => {
    if (!/^https?:\/\//i.test(url)) return;
    try {
      const ok = await Linking.canOpenURL(url);
      if (ok) await Linking.openURL(url);
    } catch {}
  };

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={openSafeUrl}
      style={[
        styles.button,
        {
          backgroundColor: brand.bgTint,
          borderColor: brand.borderTint,
          flexDirection: isRtl ? 'row-reverse' : 'row',
        },
      ]}
    >
      <View style={[styles.logoBox, { backgroundColor: brand.accentColor }]}>
        <BrandLogoGlyph iconKey={brand.iconKey} />
      </View>

      <View style={{ flex: 1 }}>
        <Text
          numberOfLines={1}
          style={{
            color: colors.textDefault,
            fontFamily: fonts.bold,
            fontSize: 13,
            textAlign: isRtl ? 'right' : 'left',
          }}
        >
          {label || brand.platform}
        </Text>
        <Text
          numberOfLines={1}
          style={{
            color: brand.accentColor,
            fontFamily: fonts.extraBold,
            fontSize: 10.5,
            textAlign: isRtl ? 'right' : 'left',
          }}
        >
          {brand.platform}
        </Text>
      </View>

      <View style={[styles.openBadge, { backgroundColor: `${brand.accentColor}1E` }]}>
        <ExternalLink size={14} color={brand.accentColor} />
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 15,
    borderWidth: 1,
  },
  logoBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
  },
  openBadge: {
    width: 28,
    height: 28,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
