import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { forgotPassword } from '../../services/authService';

const ForgotPasswordScreen = () => {
  const navigation = useNavigation<any>();
  const [step, setStep] = useState(1);
  const [emailOrMobile, setEmailOrMobile] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Web safe alert
  const customAlert = (title: string, message: string) => {
    if (Platform.OS === 'web') {
      window.alert(`${title}\n\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const handleSendResetLink = async () => {
    const email = emailOrMobile.trim();
    if (!email || !email.includes('@')) {
      customAlert('Error', 'Please enter your registered email address');
      return;
    }
    try {
      setSubmitting(true);
      await forgotPassword(email);
      setStep(4);
    } catch (error: any) {
      customAlert('Error', error?.response?.data?.message || 'Failed to send password reset link');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
        <Text style={styles.backButtonText}>⬅️ Back to Login</Text>
      </TouchableOpacity>

      <Text style={styles.title}>Forgot Password</Text>
      <Text style={styles.subtitle}>
        {step === 1 && 'Enter your registered email address to receive a password reset link.'}
        {step === 4 && `A password reset link has been sent to ${emailOrMobile.trim()}. Please check your inbox.`}
      </Text>

      {/* Step 1: Request Reset Link */}
      {step === 1 && (
        <View style={styles.formContainer}>
          <TextInput
            placeholder="Registered Email Address"
            style={styles.input}
            value={emailOrMobile}
            onChangeText={setEmailOrMobile}
            keyboardType="email-address"
            autoCapitalize="none"
          />
          <TouchableOpacity
            style={[styles.primaryButton, submitting && { opacity: 0.6 }]}
            onPress={handleSendResetLink}
            disabled={submitting}
          >
            <Text style={styles.primaryButtonText}>
              {submitting ? 'Sending Link...' : 'Send Reset Link'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Step 4: Success */}
      {step === 4 && (
        <View style={styles.successContainer}>
          <View style={styles.iconCircle}>
            <Text style={styles.checkIcon}>✅</Text>
          </View>
          <Text style={styles.successTitle}>Password Reset Successful</Text>
          <Text style={styles.successSubtitle}>
            You can now use your new password to log in.
          </Text>
          <TouchableOpacity style={styles.primaryButton} onPress={() => navigation.navigate('Login')}>
            <Text style={styles.primaryButtonText}>Go to Login</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

export default ForgotPasswordScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F7FA',
    paddingHorizontal: 25,
    paddingTop: 80,
  },
  backButton: {
    position: 'absolute',
    top: 50,
    left: 20,
    zIndex: 10,
    padding: 10,
  },
  backButtonText: {
    fontSize: 14,
    color: '#1E88E5',
    fontWeight: 'bold',
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1E293B',
    marginBottom: 10,
    marginTop: 20,
  },
  subtitle: {
    fontSize: 14,
    color: '#64748B',
    marginBottom: 40,
  },
  formContainer: {
    width: '100%',
  },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 10,
    paddingHorizontal: 15,
    height: 50,
    marginBottom: 20,
    ...Platform.select({
      web: { outlineStyle: 'none' } as any,
    }),
  },
  disabledInput: {
    backgroundColor: '#F1F5F9',
    color: '#94A3B8',
  },
  passwordContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 10,
    paddingHorizontal: 15,
    marginBottom: 20,
    height: 50,
  },
  passwordInput: {
    flex: 1,
    height: 50,
    borderWidth: 0,
    ...Platform.select({
      web: { outlineStyle: 'none' } as any,
    }),
  },
  primaryButton: {
    backgroundColor: '#1E88E5',
    height: 50,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
  },
  primaryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  successContainer: {
    alignItems: 'center',
    marginTop: 20,
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#D1FAE5',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  checkIcon: {
    fontSize: 40,
  },
  successTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#065F46',
    marginBottom: 10,
  },
  successSubtitle: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    marginBottom: 30,
  },
});
