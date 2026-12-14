import React from 'react';
import { View, TextInput, Text, StyleSheet, TextInputProps, TouchableOpacity } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { usePreferences } from '../context/PreferencesContext';

interface InputProps extends TextInputProps {
  label: string;
  isPassword?: boolean;
  rightIcon?: React.ReactNode;
}

export const Input: React.FC<InputProps> = ({ label, isPassword, rightIcon, ...props }) => {
  const [isSecure, setIsSecure] = React.useState(isPassword);
  const { colors, fonts, isRtl } = usePreferences();

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: colors.textMuted, fontFamily: fonts.medium, textAlign: isRtl ? 'right' : 'left' }]}>
        {label}
      </Text>
      <View style={[styles.inputContainer, { backgroundColor: colors.inputBg, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
        <TextInput
          style={[styles.input, { color: colors.textDefault, fontFamily: fonts.medium, textAlign: isRtl ? 'right' : 'left' }]}
          placeholderTextColor={colors.textPlaceholder}
          secureTextEntry={isSecure}
          {...props}
        />
        {isPassword ? (
          <TouchableOpacity onPress={() => setIsSecure(!isSecure)} style={styles.iconContainer}>
            {isSecure ? (
              <EyeOff color={colors.textMuted} size={20} />
            ) : (
              <Eye color={colors.textMuted} size={20} />
            )}
          </TouchableOpacity>
        ) : rightIcon ? (
          <View style={styles.iconContainer}>{rightIcon}</View>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { marginBottom: 16 },
  label: { fontSize: 14, marginBottom: 8 },
  inputContainer: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
  },
  input: {
    flex: 1,
    height: 52,
    paddingHorizontal: 16,
    fontSize: 15,
  },
  iconContainer: { padding: 14 },
});
