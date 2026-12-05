import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AccountStatus, AppUser, authApi, PendingAccount, UserRole } from './src/api';

type Screen = 'login' | 'register' | 'adminCreate' | 'dashboard';
const roles: { value: UserRole; label: string; detail: string }[] = [
  { value: 'reporter', label: 'Reporter', detail: 'Submit and follow incident reports' },
  { value: 'investigator', label: 'Investigator', detail: 'Review assigned reports' },
  { value: 'admin', label: 'Administrator', detail: 'Manage access and oversee the system' },
];
const registrationRoles = roles.filter((item) => item.value !== 'admin');

export default function App() {
  const [screen, setScreen] = useState<Screen>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('reporter');
  const [user, setUser] = useState<AppUser | null>(null);
  const [token, setToken] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [registrationStatus, setRegistrationStatus] = useState<AccountStatus | null>(null);
  const [pendingAccounts, setPendingAccounts] = useState<PendingAccount[]>([]);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [adminExists, setAdminExists] = useState<boolean | null>(null);

  useEffect(() => {
    authApi.adminSetupStatus()
      .then(({ adminExists: exists }) => setAdminExists(exists))
      .catch((error) => {
        setAdminExists(null);
        setMessage(error instanceof Error ? error.message : 'Unable to check administrator setup status.');
      });
  }, []);

  const submit = async () => {
    setMessage('');
    setBusy(true);
    try {
      if (screen === 'register') {
        const result = await authApi.register(fullName.trim(), email.trim(), password, role);
        setRegistrationStatus(result.status);
        setPassword('');
        setMessage(result.message);
        setScreen('login');
        return;
      }
      const result = await authApi.login(email.trim(), password, role);
      setUser(result.user);
      setToken(result.token);
      setRegistrationStatus(null);
      setPendingAccounts([]);
      setPassword('');
      setScreen('dashboard');
      if (result.user.role === 'admin') {
        try {
          const pending = await authApi.pendingAccounts(result.token);
          setPendingAccounts(pending.users);
        } catch (error) {
          setMessage(error instanceof Error ? error.message : 'Unable to load pending accounts.');
        }
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    try { if (token) await authApi.logout(token); } catch { /* Clear local session offline too. */ }
    setToken('');
    setUser(null);
    setScreen('login');
    setMessage('You have been signed out.');
  };

  const approveAccount = async (account: PendingAccount) => {
    setMessage('');
    setApprovalBusy(true);
    try {
      await authApi.approveAccount(account.id, token);
      setPendingAccounts((accounts) => accounts.filter((item) => item.id !== account.id));
      setMessage(`${account.fullName}'s investigator access has been approved.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to approve this account.');
    } finally {
      setApprovalBusy(false);
    }
  };

  const refreshPendingAccounts = async () => {
    setMessage('');
    setApprovalBusy(true);
    try {
      const pending = await authApi.pendingAccounts(token);
      setPendingAccounts(pending.users);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to load pending accounts.');
    } finally {
      setApprovalBusy(false);
    }
  };

  const createAdmin = async () => {
    setMessage('');
    setBusy(true);
    try {
      await authApi.createAdmin(fullName.trim(), email.trim(), password, user?.role === 'admin' ? token : undefined);
      setAdminExists(true);
      setFullName('');
      setPassword('');
      if (user?.role === 'admin') {
        setMessage('Administrator account created.');
        setScreen('dashboard');
      } else {
        setRole('admin');
        setMessage('Administrator account created. Sign in with your new credentials.');
        setScreen('login');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to create the administrator account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe}>
        <StatusBar style="light" />
        <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <View style={styles.brandIcon}><Text style={styles.brandGlyph}>!</Text></View>
            <Text style={styles.brand}>SENTINEL</Text>
            <Text style={styles.tagline}>INCIDENT REPORTING SYSTEM</Text>
          </View>

          {screen === 'dashboard' && user ? (
            <View style={styles.card}>
              <Text style={styles.eyebrow}>YOUR WORKSPACE</Text>
              <Text style={styles.title}>Good day, {user.fullName.split(' ')[0]}</Text>
              <Text style={styles.subtle}>Signed in as {user.email}</Text>
              <View style={styles.rolePill}><Text style={styles.rolePillText}>{roleLabel(user.role)}</Text></View>
              <View style={styles.divider} />
              <Text style={styles.sectionTitle}>{dashboardHeading(user.role)}</Text>
              <Text style={styles.description}>{roleDescription(user.role)}</Text>
              <View style={styles.dashboardGrid}>
                {dashboardItems(user.role).map((item, index) => (
                  <DashboardItem key={item.title} number={`0${index + 1}`} title={item.title} description={item.description} />
                ))}
              </View>
              {user.role === 'admin' && (
                <View style={styles.approvals}>
                  <Pressable accessibilityRole="button" onPress={() => { setFullName(''); setEmail(''); setPassword(''); setMessage(''); setScreen('adminCreate'); }}>
                    <Text style={styles.refreshText}>Create administrator account</Text>
                  </Pressable>
                  <View style={styles.approvalsHeading}>
                    <Text style={styles.sectionTitle}>Pending investigator access</Text>
                    <Pressable accessibilityRole="button" onPress={refreshPendingAccounts} disabled={approvalBusy}>
                      <Text style={styles.refreshText}>Refresh</Text>
                    </Pressable>
                  </View>
                  {pendingAccounts.length === 0 ? (
                    <Text style={styles.noteText}>No investigator requests are waiting for approval.</Text>
                  ) : pendingAccounts.map((account) => (
                    <View key={account.id} style={styles.accountRow}>
                      <View style={styles.accountCopy}>
                        <Text style={styles.itemTitle}>{account.fullName}</Text>
                        <Text style={styles.itemDescription}>{account.email}</Text>
                      </View>
                      <Pressable accessibilityRole="button" onPress={() => approveAccount(account)} disabled={approvalBusy} style={[styles.approveButton, approvalBusy && styles.buttonDisabled]}>
                        <Text style={styles.approveText}>Approve</Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}
              {message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}
              <View style={styles.noteBox}>
                <Text style={styles.noteTitle}>WORKSPACE STATUS</Text>
                <Text style={styles.noteText}>Your account is active. Report and case-management tools will appear here when the incident workflow is connected.</Text>
              </View>
              <ActionButton label="Sign out" onPress={signOut} secondary />
            </View>
          ) : screen === 'adminCreate' ? (
            <View style={styles.card}>
              <Text style={styles.eyebrow}>{user ? 'ADMINISTRATION' : 'INITIAL SETUP'}</Text>
              <Text style={styles.title}>Create administrator</Text>
              <Text style={styles.subtle}>Enter the administrator's details. Use a strong password with at least 10 characters.</Text>
              <Field label="FULL NAME" value={fullName} onChangeText={setFullName} placeholder="Administrator name" autoCapitalize="words" />
              <Field label="EMAIL ADDRESS" value={email} onChangeText={setEmail} placeholder="you@organization.com" keyboardType="email-address" autoCapitalize="none" />
              <Field label="PASSWORD" value={password} onChangeText={setPassword} placeholder="At least 10 characters" secureTextEntry />
              {message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}
              <ActionButton label="Create administrator" onPress={createAdmin} disabled={busy || !fullName.trim() || !email || password.length < 10}>
                {busy ? <ActivityIndicator color="#fff" /> : null}
              </ActionButton>
              <Pressable style={styles.switchButton} onPress={() => { setMessage(''); setScreen(user ? 'dashboard' : 'login'); }}>
                <Text style={styles.switchText}>Back to {user ? 'dashboard' : 'sign in'}</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.eyebrow}>{screen === 'register' ? 'CREATE AN ACCOUNT' : 'SECURE ACCESS'}</Text>
              <Text style={styles.title}>{screen === 'register' ? 'Join your team' : 'Welcome back'}</Text>
              <Text style={styles.subtle}>{screen === 'register' ? 'Register for the incident response workspace.' : 'Sign in to continue to your workspace.'}</Text>

              {screen === 'register' && <Field label="FULL NAME" value={fullName} onChangeText={setFullName} placeholder="Your name" autoCapitalize="words" />}
              <Field label="EMAIL ADDRESS" value={email} onChangeText={setEmail} placeholder="you@organization.com" keyboardType="email-address" autoCapitalize="none" />
              <Field label="PASSWORD" value={password} onChangeText={setPassword} placeholder={screen === 'register' ? 'At least 10 characters' : 'Your password'} secureTextEntry />

              <View style={styles.field}>
                <Text style={styles.label}>{screen === 'register' ? 'SELECT YOUR ROLE' : 'SIGN IN AS'}</Text>
                {(screen === 'register' ? registrationRoles : roles).map((item) => (
                  <Pressable key={item.value} accessibilityRole="radio" accessibilityState={{ selected: role === item.value }} onPress={() => setRole(item.value)} style={[styles.roleOption, role === item.value && styles.roleOptionSelected]}>
                    <View style={[styles.radio, role === item.value && styles.radioSelected]}>{role === item.value && <View style={styles.radioDot} />}</View>
                    <View style={styles.roleCopy}><Text style={styles.roleName}>{item.label}</Text><Text style={styles.roleDetail}>{item.detail}</Text></View>
                  </Pressable>
                ))}
                {screen === 'register' && <Text style={styles.warning}>Investigator accounts need administrator approval. Administrator accounts are created from sign-in setup or by an existing administrator.</Text>}
              </View>

              {message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}
              <ActionButton label={screen === 'register' ? 'Create account' : 'Sign in'} onPress={submit} disabled={busy || !email || !password || (screen === 'register' && !fullName.trim())}>
                {busy ? <ActivityIndicator color="#fff" /> : null}
              </ActionButton>
              <Pressable style={styles.switchButton} onPress={() => { setMessage(''); if (screen === 'login' && role === 'admin') setRole('reporter'); setScreen(screen === 'register' ? 'login' : 'register'); }}>
                <Text style={styles.switchText}>{screen === 'register' ? 'Already registered? ' : 'New to Sentinel? '}<Text style={styles.switchLink}>{screen === 'register' ? 'Sign in' : 'Create an account'}</Text></Text>
              </Pressable>
              {screen === 'login' && adminExists === false && (
                <Pressable style={styles.switchButton} onPress={() => { setFullName(''); setPassword(''); setRole('admin'); setMessage(''); setScreen('adminCreate'); }}>
                  <Text style={styles.switchLink}>Set up the first administrator</Text>
                </Pressable>
              )}
              {screen === 'login' && registrationStatus === 'pending' && <Text style={styles.pendingHint}>Your registration is awaiting administrator approval.</Text>}
            </View>
          )}
            <Text style={styles.footer}>INCIDENT RESPONSE · ACCESS CONTROLLED</Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function Field(props: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; secureTextEntry?: boolean; keyboardType?: 'email-address'; autoCapitalize?: 'none' | 'words' }) {
  return <View style={styles.field}><Text style={styles.label}>{props.label}</Text><TextInput style={styles.input} value={props.value} onChangeText={props.onChangeText} placeholder={props.placeholder} placeholderTextColor="#758196" secureTextEntry={props.secureTextEntry} keyboardType={props.keyboardType} autoCapitalize={props.autoCapitalize} autoCorrect={false} /></View>;
}

function ActionButton(props: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; children?: React.ReactNode }) {
  return <Pressable accessibilityRole="button" onPress={props.onPress} disabled={props.disabled} style={[styles.button, props.secondary && styles.buttonSecondary, props.disabled && styles.buttonDisabled]}>{props.children ?? <Text style={[styles.buttonText, props.secondary && styles.buttonSecondaryText]}>{props.label}</Text>}</Pressable>;
}

function DashboardItem({ number, title, description }: { number: string; title: string; description: string }) {
  return <View style={styles.dashboardItem}><Text style={styles.itemNumber}>{number}</Text><View style={styles.itemCopy}><Text style={styles.itemTitle}>{title}</Text><Text style={styles.itemDescription}>{description}</Text></View></View>;
}

function roleLabel(role: UserRole) { return roles.find((item) => item.value === role)?.label ?? 'User'; }
function roleDescription(role: UserRole) { return roles.find((item) => item.value === role)?.detail ?? 'Your response workspace.'; }
function dashboardHeading(role: UserRole) { return ({ reporter: 'Reporter dashboard', investigator: 'Investigator dashboard', admin: 'Administration dashboard' })[role]; }
function dashboardItems(role: UserRole) {
  return {
    reporter: [
      { title: 'My reports', description: 'Create and follow the status of your incident reports.' },
      { title: 'Recent updates', description: 'See responses and changes to reports you submitted.' },
    ],
    investigator: [
      { title: 'Assigned cases', description: 'Review incidents assigned to your account.' },
      { title: 'Investigation updates', description: 'Record findings and follow case progress.' },
    ],
    admin: [
      { title: 'Account approvals', description: 'Review access requests and manage account status.' },
      { title: 'System oversight', description: 'Monitor activity and role access across the system.' },
    ],
  }[role];
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#08111f' },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 22, paddingVertical: 34, maxWidth: 560, width: '100%', alignSelf: 'center' },
  header: { alignItems: 'center', marginBottom: 26 },
  brandIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#ef6a45', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  brandGlyph: { color: '#fff', fontSize: 27, fontWeight: '900' },
  brand: { color: '#f6f8fb', fontSize: 13, letterSpacing: 4, fontWeight: '800' },
  tagline: { color: '#8996aa', fontSize: 9, letterSpacing: 2, marginTop: 5 },
  card: { backgroundColor: '#111d2d', borderColor: '#223248', borderWidth: 1, borderRadius: 22, padding: 23 },
  eyebrow: { color: '#ef8465', letterSpacing: 2, fontSize: 10, fontWeight: '800', marginBottom: 10 },
  title: { color: '#f6f8fb', fontSize: 26, fontWeight: '700', letterSpacing: -0.5 },
  subtle: { color: '#9aa8bb', fontSize: 13, lineHeight: 20, marginTop: 7, marginBottom: 23 },
  field: { marginBottom: 17 },
  label: { color: '#bac5d4', fontSize: 10, fontWeight: '700', letterSpacing: 1.2, marginBottom: 8 },
  input: { borderWidth: 1, borderColor: '#34445a', borderRadius: 12, backgroundColor: '#0c1726', paddingHorizontal: 14, paddingVertical: 13, color: '#f6f8fb', fontSize: 14 },
  roleOption: { borderWidth: 1, borderColor: '#34445a', borderRadius: 12, backgroundColor: '#0c1726', padding: 12, flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  roleOptionSelected: { borderColor: '#ef8465', backgroundColor: '#2a2025' },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: '#738199', alignItems: 'center', justifyContent: 'center', marginRight: 11 },
  radioSelected: { borderColor: '#ef8465' },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#ef8465' },
  roleCopy: { flex: 1 },
  roleName: { color: '#edf1f7', fontSize: 13, fontWeight: '700' },
  roleDetail: { color: '#95a2b5', fontSize: 11, lineHeight: 16, marginTop: 3 },
  warning: { color: '#f2b58f', fontSize: 11, lineHeight: 16, marginTop: 3 },
  button: { minHeight: 48, borderRadius: 12, backgroundColor: '#ed704d', alignItems: 'center', justifyContent: 'center', marginTop: 4, flexDirection: 'row' },
  buttonText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  buttonSecondary: { backgroundColor: 'transparent', borderColor: '#405069', borderWidth: 1, marginTop: 24 },
  buttonSecondaryText: { color: '#d5deea' },
  buttonDisabled: { opacity: 0.48 },
  switchButton: { alignItems: 'center', paddingTop: 19, paddingBottom: 2 },
  switchText: { color: '#9aa8bb', fontSize: 12 },
  switchLink: { color: '#f28a6b', fontWeight: '700' },
  message: { color: '#f5b19a', fontSize: 12, lineHeight: 18, marginBottom: 12 },
  pendingHint: { color: '#f2b58f', textAlign: 'center', fontSize: 11, marginTop: 13 },
  footer: { textAlign: 'center', color: '#5e6c80', fontSize: 9, letterSpacing: 1.7, marginTop: 22 },
  rolePill: { alignSelf: 'flex-start', backgroundColor: '#38251f', borderRadius: 99, paddingHorizontal: 12, paddingVertical: 7, marginTop: 2 },
  rolePillText: { color: '#ffad8d', fontSize: 11, fontWeight: '700' },
  divider: { height: 1, backgroundColor: '#26364a', marginVertical: 23 },
  sectionTitle: { color: '#f4f6fa', fontWeight: '700', fontSize: 17 },
  description: { color: '#9aa8bb', fontSize: 12, lineHeight: 18, marginTop: 7, marginBottom: 18 },
  dashboardItem: { flexDirection: 'row', backgroundColor: '#0c1726', borderColor: '#293a50', borderWidth: 1, borderRadius: 14, padding: 15, marginTop: 9 },
  dashboardGrid: { marginTop: -9 },
  approvals: { marginTop: 22 },
  approvalsHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  refreshText: { color: '#f28a6b', fontSize: 12, fontWeight: '700' },
  accountRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0c1726', borderColor: '#293a50', borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 8 },
  accountCopy: { flex: 1, marginRight: 10 },
  approveButton: { borderRadius: 9, backgroundColor: '#ed704d', paddingHorizontal: 12, paddingVertical: 9 },
  approveText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  itemNumber: { color: '#ef8465', fontWeight: '800', fontSize: 12, marginRight: 13, marginTop: 2 },
  itemCopy: { flex: 1 },
  itemTitle: { color: '#edf1f7', fontSize: 13, fontWeight: '700' },
  itemDescription: { color: '#95a2b5', fontSize: 11, lineHeight: 17, marginTop: 4 },
  noteBox: { backgroundColor: '#182538', borderRadius: 10, padding: 12, marginTop: 15 },
  noteTitle: { color: '#efb09b', fontSize: 9, fontWeight: '800', letterSpacing: 1.2, marginBottom: 5 },
  noteText: { color: '#98a7ba', fontSize: 11, lineHeight: 16 },
});
