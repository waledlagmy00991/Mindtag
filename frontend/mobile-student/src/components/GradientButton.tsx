import React from 'react';
import { TouchableOpacity, Text, StyleSheet, TouchableOpacityProps } from 'react-native';
import { ArrowRight, ArrowLeft } from 'lucide-react-native';
import { usePreferences } from '../context/PreferencesContext';

interface ButtonProps extends TouchableOpacityProps {
  title: string;
  showIcon?: boolean;
}

export const GradientButton: React.FC<ButtonProps> = ({ title, showIcon = true, style, ...props }) => {
  const { colors, fonts, isRtl } = usePreferences();
  const ArrowIcon = isRtl ? ArrowLeft : ArrowRight;

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      style={[
        styles.button,
        {
          backgroundColor: colors.primary,
          flexDirection: isRtl ? 'row-reverse' : 'row',
        },
        style,
      ]}
      {...props}
    >
      <Text style={[styles.title, { color: colors.buttonText, fontFamily: fonts.bold }]}>{title}</Text>
      {showIcon && <ArrowIcon color={colors.buttonText} size={18} />}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    width: '100%',
    height: 50,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 15,
  },
});
