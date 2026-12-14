import React from 'react';
import { View, StyleSheet } from 'react-native';
import { usePreferences } from '../context/PreferencesContext';

interface Props {
  children: React.ReactNode;
}

export const GradientBackground: React.FC<Props> = ({ children }) => {
  const { colors } = usePreferences();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
});
