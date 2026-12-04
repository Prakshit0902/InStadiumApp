import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  ToastAndroid,
  View,
} from 'react-native';
import * as AuthSession from 'expo-auth-session';
import { useRouter } from 'expo-router';
import { useSSO } from '@clerk/clerk-expo';
import { useAuth } from '@/hooks/use-auth';
import { GridLoader } from '@/components/ui/GridLoader';
import { landingColors } from '@/components/landing/theme';

type Mode = 'sign-in' | 'sign-up';

function showToast(message: string) {
  if (Platform.OS === 'android') {
    ToastAndroid.show(message, ToastAndroid.SHORT);
  }
}

function extractErrorMessage(value: unknown) {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const target = value as Record<string, unknown>;

  if (typeof target.message === 'string' && target.message.trim()) {
    return target.message;
  }

  const errors = target.errors;
  if (Array.isArray(errors) && errors.length > 0) {
    const first = errors[0];
    if (first && typeof first === 'object') {
      const firstMessage = (first as Record<string, unknown>).message;
      if (typeof firstMessage === 'string' && firstMessage.trim()) {
        return firstMessage;
      }
    }
  }

  return null;
}

function stringifyStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return '';
  }

  return value
    .map((entry) => (typeof entry === 'string' ? entry.trim() : ''))
    .filter(Boolean)
    .join(', ');
}

export default function AuthScreen() {
  const router = useRouter();
  const { initialized, isAuthenticated, user, signIn, signOut, signUp, refreshProfile, updateProfile } = useAuth();
  const { startSSOFlow } = useSSO();
  const profileGreetingName = useMemo(() => {
    const name = user?.name?.trim();
    if (name) {
      return name;
    }

    const emailPrefix = user?.email?.split('@')[0]?.trim();
    if (emailPrefix) {
      return emailPrefix;
    }

    return 'User';
  }, [user?.email, user?.name]);

  const [mode, setMode] = useState<Mode>('sign-in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [profileName, setProfileName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profileImageUrl, setProfileImageUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const title = useMemo(() => (mode === 'sign-in' ? 'Sign In' : 'Create Account'), [mode]);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }

    setProfileName(user?.name || '');
    setProfileEmail(user?.email || '');
    setProfileImageUrl(user?.imageUrl || '');
  }, [isAuthenticated, user?.email, user?.imageUrl, user?.name]);

  async function onSubmit() {
    if (!email.trim() || !password.trim() || (mode === 'sign-up' && !name.trim())) {
      setMessage('Please fill all required fields.');
      return;
    }

    setSubmitting(true);
    setMessage(null);

    const result =
      mode === 'sign-in'
        ? await signIn(email.trim(), password)
        : await signUp(name.trim(), email.trim(), password);

    setSubmitting(false);

    if (!result.ok) {
      setMessage(result.message || 'Authentication failed.');
      return;
    }

    if (result.message) {
      setMessage(result.message);
    } else {
      setMessage(mode === 'sign-in' ? 'Signed in successfully.' : 'Account created successfully.');
    }

    if (mode === 'sign-in') {
      showToast(`Hello, ${profileGreetingName}`);
      router.replace('/');
    }
  }

  async function onRefreshProfile() {
    setSubmitting(true);
    setMessage(null);
    const result = await refreshProfile();
    setSubmitting(false);

    if (!result.ok) {
      setMessage(result.message || 'Failed to refresh profile.');
      return;
    }

    setMessage('Profile refreshed from backend.');
  }

  async function onSignOut() {
    setSubmitting(true);
    setMessage(null);
    await signOut();
    setSubmitting(false);
    setMessage('Signed out.');
  }

  async function onContinueWithProvider(provider: 'oauth_google' | 'oauth_github') {
    setSubmitting(true);
    setMessage(null);

    try {
      const ssoCallbackPath = 'sso-callback';
      const redirectUrl = AuthSession.makeRedirectUri({
        scheme: 'instadiumapp',
        path: ssoCallbackPath,
      });
      console.warn(`[OAuth] startSSOFlow provider=${provider} redirectUrl=${redirectUrl}`);
      const result = await startSSOFlow({
        strategy: provider,
        redirectUrl,
      });
      console.warn(
        `[OAuth] startSSOFlow result createdSessionId=${Boolean(result.createdSessionId)} setActive=${Boolean(
          result.setActive
        )} authSessionType=${result.authSessionResult?.type || 'none'} signInStatus=${result.signIn?.status || 'none'} signUpStatus=${
          result.signUp?.status || 'none'
        }`
      );

      if (result.createdSessionId && result.setActive) {
        console.warn('[OAuth] setActive start');
        await result.setActive({ session: result.createdSessionId });
        console.warn('[OAuth] setActive complete');
        const profile = await refreshProfile();
        console.warn(`[OAuth] refreshProfile ok=${profile.ok} message=${profile.message || 'none'}`);
        setMessage(profile.ok ? 'Signed in successfully.' : 'Signed in. Backend profile refresh failed.');
        showToast(`Hello, ${profileGreetingName}`);
        router.replace('/');
        return;
      }

      const signInStatus = result.signIn?.status;
      const signUpStatus = result.signUp?.status;

      if (signUpStatus === 'missing_requirements') {
        const missingFields = stringifyStringArray((result.signUp as unknown as Record<string, unknown>)?.missingFields);
        const unverifiedFields = stringifyStringArray(
          (result.signUp as unknown as Record<string, unknown>)?.unverifiedFields
        );
        const details = [
          missingFields ? `missing fields: ${missingFields}` : '',
          unverifiedFields ? `unverified fields: ${unverifiedFields}` : '',
        ]
          .filter(Boolean)
          .join(' | ');

        setMessage(
          details
            ? `OAuth returned missing requirements in Clerk (${details}).`
            : 'OAuth returned missing requirements in Clerk. Check Sign-up settings in Clerk Dashboard.'
        );
        return;
      }

      if (signInStatus && signInStatus !== 'complete') {
        setMessage(`OAuth sign-in did not finish in Clerk (status: ${signInStatus}).`);
        return;
      }

      if (signUpStatus && signUpStatus !== 'complete') {
        setMessage(`OAuth sign-up did not finish in Clerk (status: ${signUpStatus}).`);
        return;
      }

      const authResultType = result.authSessionResult?.type;
      if (authResultType === 'cancel' || authResultType === 'dismiss') {
        console.warn(`[OAuth] auth session ended with type=${authResultType}`);
        setMessage('Sign in was cancelled before completion.');
        return;
      }

      console.warn(`[OAuth] callback returned without session authSessionType=${authResultType || 'none'}`);
      setMessage(`OAuth callback returned without a session (auth result: ${authResultType || 'unknown'}).`);
    } catch (error) {
      const errorMessage = extractErrorMessage(error);
      console.error(
        `[OAuth] Unable to complete Clerk OAuth sign in error=${errorMessage || 'unknown'} raw=${JSON.stringify(error)}`
      );
      setMessage(errorMessage ? `Unable to complete Clerk OAuth sign in: ${errorMessage}` : 'Unable to complete Clerk OAuth sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  async function onSaveProfile() {
    setSubmitting(true);
    setMessage(null);

    const result = await updateProfile({
      name: profileName,
      email: profileEmail,
      imageUrl: profileImageUrl,
    });

    setSubmitting(false);
    setMessage(result.message || (result.ok ? 'Profile updated.' : 'Failed to update profile.'));
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.kicker}>Clerk Auth</Text>
          <Text style={styles.title}>{isAuthenticated ? `Hello, ${profileGreetingName}` : title}</Text>
          <Text style={styles.subtitle}>
            {isAuthenticated
              ? 'Your token is active for protected backend routes.'
                : 'Sign in with Clerk to access protected routes.'}
          </Text>
        </View>

        {!initialized ? (
          <View style={styles.loadingWrap}>
            <GridLoader size={60} color={landingColors.rose} speed={1.5} />
          </View>
        ) : null}

        {isAuthenticated ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Hello, {profileGreetingName}</Text>
            {profileImageUrl ? <Image source={{ uri: profileImageUrl }} style={styles.avatar} /> : null}

            <TextInput
              value={profileName}
              onChangeText={setProfileName}
              style={styles.input}
              autoCapitalize="words"
              placeholder="Full name"
              placeholderTextColor="rgba(27, 23, 23, 0.45)"
            />

            <TextInput
              value={profileEmail}
              onChangeText={setProfileEmail}
              style={styles.input}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="Email"
              placeholderTextColor="rgba(27, 23, 23, 0.45)"
            />

            <TextInput
              value={profileImageUrl}
              onChangeText={setProfileImageUrl}
              style={styles.input}
              autoCapitalize="none"
              placeholder="Profile photo URL"
              placeholderTextColor="rgba(27, 23, 23, 0.45)"
            />

            <Text style={styles.infoText}>User ID: {user?.sub || 'Not available'}</Text>
            <Text style={[styles.infoText, { fontWeight: '700', marginTop: 4, color: '#810000' }]}>
              Stadium Visits: {user?.visitCount ?? 0}
            </Text>

            <Pressable style={styles.button} onPress={onSaveProfile} disabled={submitting}>
              <Text style={styles.buttonText}>Save Profile</Text>
            </Pressable>

            <Pressable style={[styles.button, styles.secondaryButton]} onPress={onRefreshProfile} disabled={submitting}>
              <Text style={[styles.buttonText, styles.secondaryButtonText]}>Refresh Profile</Text>
            </Pressable>

            <Pressable style={styles.button} onPress={onSignOut} disabled={submitting}>
              <Text style={styles.buttonText}>Sign Out</Text>
            </Pressable>

            <Pressable style={styles.linkButton} onPress={() => router.back()}>
              <Text style={styles.linkText}>Back</Text>
            </Pressable>

            <Pressable style={styles.linkButton} onPress={() => router.replace('/')}>
              <Text style={styles.linkText}>Go To Home</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.socialTitle}>Continue with Clerk</Text>

            <Pressable
              style={[styles.button, styles.secondaryButton]}
              onPress={() => onContinueWithProvider('oauth_google')}
              disabled={submitting}>
              <Text style={[styles.buttonText, styles.secondaryButtonText]}>Continue with Google</Text>
            </Pressable>

            <Pressable
              style={[styles.button, styles.secondaryButton]}
              onPress={() => onContinueWithProvider('oauth_github')}
              disabled={submitting}>
              <Text style={[styles.buttonText, styles.secondaryButtonText]}>Continue with GitHub</Text>
            </Pressable>

            {/* Required by Clerk for sign-up-capable custom flows when bot protection is enabled. */}
            <View nativeID="clerk-captcha" />

            <Text style={styles.orText}>or use email</Text>

            <View style={styles.modeRow}>
              <Pressable
                onPress={() => setMode('sign-in')}
                style={[styles.modeButton, mode === 'sign-in' && styles.modeButtonActive]}>
                <Text style={[styles.modeText, mode === 'sign-in' && styles.modeTextActive]}>Sign In</Text>
              </Pressable>
              <Pressable
                onPress={() => setMode('sign-up')}
                style={[styles.modeButton, mode === 'sign-up' && styles.modeButtonActive]}>
                <Text style={[styles.modeText, mode === 'sign-up' && styles.modeTextActive]}>Sign Up</Text>
              </Pressable>
            </View>

            {mode === 'sign-up' ? (
              <TextInput
                value={name}
                onChangeText={setName}
                style={styles.input}
                autoCapitalize="words"
                placeholder="Full name"
                placeholderTextColor="rgba(27, 23, 23, 0.45)"
              />
            ) : null}

            <TextInput
              value={email}
              onChangeText={setEmail}
              style={styles.input}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="Email"
              placeholderTextColor="rgba(27, 23, 23, 0.45)"
            />

            <TextInput
              value={password}
              onChangeText={setPassword}
              style={styles.input}
              secureTextEntry
              autoCapitalize="none"
              placeholder="Password"
              placeholderTextColor="rgba(27, 23, 23, 0.45)"
            />

            <Pressable style={styles.button} onPress={onSubmit} disabled={submitting}>
              <Text style={styles.buttonText}>{submitting ? 'Please wait...' : title}</Text>
            </Pressable>
          </View>
        )}

        {message ? <Text style={styles.message}>{message}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#faf7f2',
  },
  container: {
    padding: 20,
    gap: 14,
  },
  header: {
    gap: 8,
  },
  kicker: {
    color: '#810000',
    textTransform: 'uppercase',
    letterSpacing: 2,
    fontSize: 11,
    fontWeight: '700',
  },
  title: {
    color: '#281f1f',
    fontSize: 34,
    lineHeight: 38,
    fontWeight: '600',
  },
  subtitle: {
    color: '#5a4e4e',
    fontSize: 13,
    lineHeight: 19,
  },
  loadingWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: landingColors.blush,
    paddingHorizontal: 16,
    paddingVertical: 20,
    borderRadius: 16,
    alignSelf: 'center',
    marginBottom: 20,
    width: '100%',
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(129, 0, 0, 0.12)',
    padding: 14,
    gap: 10,
  },
  cardTitle: {
    color: '#281f1f',
    fontSize: 18,
    fontWeight: '700',
  },
  socialTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1b1717',
    marginBottom: 8,
  },
  orText: {
    textAlign: 'center',
    color: '#6f6f79',
    marginBottom: 12,
    marginTop: 2,
    fontWeight: '600',
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(129, 0, 0, 0.25)',
    alignSelf: 'center',
    backgroundColor: '#f7efef',
  },
  modeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 4,
  },
  modeButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: 'rgba(129, 0, 0, 0.18)',
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: 'center',
  },
  modeButtonActive: {
    backgroundColor: '#810000',
    borderColor: '#810000',
  },
  modeText: {
    color: '#810000',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  modeTextActive: {
    color: '#fff',
  },
  input: {
    borderWidth: 1,
    borderColor: 'rgba(40, 31, 31, 0.16)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#281f1f',
    backgroundColor: '#fff',
  },
  button: {
    marginTop: 2,
    backgroundColor: '#810000',
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButton: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#810000',
  },
  buttonText: {
    color: '#fff',
    fontSize: 12,
    letterSpacing: 1,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  secondaryButtonText: {
    color: '#810000',
  },
  linkButton: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  linkText: {
    color: '#810000',
    fontSize: 13,
    fontWeight: '600',
  },
  infoText: {
    color: '#5a4e4e',
    fontSize: 13,
    lineHeight: 18,
  },
  message: {
    color: '#5a4e4e',
    fontSize: 13,
  },
});
