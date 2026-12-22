import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  ImageBackground,
  Image,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import * as Notifications from "expo-notifications";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./src/lib/supabase";
import { getEffectiveModules } from "./src/lib/permissions";
import { registerForPushNotifications, unregisterForPushNotifications } from "./src/lib/notifications";

type Tab = "Home" | "Leads" | "Tasks" | "Calls" | "WhatsApp" | "Settings";
type Lead = {
  id: string;
  ciu_number: string | null;
  name: string | null;
  phone: string | null;
  email: string | null;
  product_service: string | null;
  status: string | null;
  follow_up_status: string | null;
  next_follow_up_at: string | null;
  assigned_to: string | null;
  created_at: string;
};
type Task = {
  id: string;
  title: string;
  description: string | null;
  task_type: string;
  lead_id: string | null;
  assigned_to: string | null;
  due_at: string | null;
  status: string;
  priority: string | null;
  created_at: string;
};
type Interaction = {
  id: string;
  channel: string;
  reason: string;
  response: string;
  notes: string | null;
  outcome: string;
  contacted_at: string;
  follow_up_at: string | null;
  assigned_to: string | null;
  lead_id: string | null;
};
type Profile = { full_name: string | null; role: string | null; is_active?: boolean | null; must_change_password?: boolean | null; module_permissions?: string[] | null };

const GREEN = "#08734f";
const GREEN_DARK = "#07543d";
const GREEN_PALE = "#e9f6ef";
const INK = "#172b22";
const MUTED = "#687970";
const LINE = "#e2eae5";

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [booting, setBooting] = useState(true);
  const [unlocking, setUnlocking] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("Home");
  const [profile, setProfile] = useState<Profile>({ full_name: null, role: null });
  const [leads, setLeads] = useState<Lead[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [search, setSearch] = useState("");
  const [loadingData, setLoadingData] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [notice, setNotice] = useState("");
  const [loginBackground, setLoginBackground] = useState<string | null>(null);
  const [loginLogo, setLoginLogo] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadBranding() {
      try {
        // Public login must work on a fresh install without an authenticated
        // session or previously cached browser settings.
        const { data, error } = await supabase.rpc("get_public_crm_branding");
        if (error) throw error;
        const settings = data as { logo_data_url?: string | null; preferences?: { bannerImageDataUrl?: string | null } } | null;
        if (active && settings?.logo_data_url) setLoginLogo(settings.logo_data_url);
        if (active && settings?.preferences?.bannerImageDataUrl) {
          setLoginBackground(settings.preferences.bannerImageDataUrl);
        }
        if (active && !settings?.logo_data_url) {
          setNotice("The official CIU logo was not returned by the branding service. Please contact the CRM administrator.");
        }
      } catch (error) {
        console.warn("Could not load CIU CRM login branding", error);
        if (active) setNotice("Unable to load the CIU logo. Check your internet connection and try again.");
      }
    }
    void loadBranding();
    return () => { active = false; };
  }, []);

  const loadData = useCallback(async (userId: string) => {
    setLoadingData(true);
    const profileResult = await supabase
      .from("profiles")
      .select("full_name, role, is_active, must_change_password, module_permissions")
      .eq("id", userId)
      .maybeSingle();
    const loadedProfile = profileResult.data as Profile | null;

    if (
      profileResult.error ||
      !loadedProfile ||
      loadedProfile.is_active !== true ||
      loadedProfile.must_change_password === true
    ) {
      setLoadingData(false);
      setNotice(
        loadedProfile?.must_change_password
          ? "Please sign in to the CIU CRM website and complete your required password change before using the mobile app."
          : "This CRM account is unavailable. Contact your CRM administrator."
      );
      await supabase.auth.signOut();
      return;
    }

    setProfile(loadedProfile);

    let leadsQuery = supabase
      .from("leads")
      .select("id, ciu_number, name, phone, email, product_service, status, follow_up_status, next_follow_up_at, assigned_to, created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    let tasksQuery = supabase
      .from("tasks")
      .select("id, title, description, task_type, lead_id, assigned_to, due_at, status, priority, created_at")
      .order("due_at", { ascending: true })
      .limit(100);

    // Match the existing CRM's salesperson scoping. Supabase RLS remains the security boundary.
    if (loadedProfile.role === "salesperson") {
      leadsQuery = leadsQuery.eq("assigned_to", userId);
      tasksQuery = tasksQuery.eq("assigned_to", userId);
    }

    const modules = getEffectiveModules(loadedProfile.role, loadedProfile.module_permissions);
    let dataError = false;

    if (modules.includes("leads")) {
      const leadsResult = await leadsQuery;
      if (!leadsResult.error) setLeads((leadsResult.data || []) as Lead[]);
      else dataError = true;
    } else {
      setLeads([]);
    }

    if (modules.includes("tasks")) {
      const tasksResult = await tasksQuery;
      if (!tasksResult.error) setTasks((tasksResult.data || []) as Task[]);
      else dataError = true;
    } else {
      setTasks([]);
    }

    if (modules.includes("call_centre") || modules.includes("whatsapp")) {
      const interactionResult = await supabase
        .from("engagement_interactions")
        .select("id, channel, reason, response, notes, outcome, contacted_at, follow_up_at, assigned_to, lead_id")
        .order("contacted_at", { ascending: false })
        .limit(100);
      if (!interactionResult.error) setInteractions((interactionResult.data || []) as Interaction[]);
      else dataError = true;
    } else {
      setInteractions([]);
    }

    if (profileResult.error || dataError) {
      setNotice("Some CRM data could not load. Check your connection and your account's CRM permissions.");
    } else {
      setNotice("");
    }
    setLoadingData(false);
  }, []);

  useEffect(() => {
    let active = true;
    async function start() {
      const enabled = (await SecureStore.getItemAsync("ciu_biometric_enabled")) === "true";
      const pushEnabled = (await SecureStore.getItemAsync("ciu_notifications_enabled")) === "true";
      if (active) {
        setBiometricEnabled(enabled);
        setNotificationsEnabled(pushEnabled);
      }
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      if (data.session && enabled) {
        setUnlocking(true);
        const hardware = await LocalAuthentication.hasHardwareAsync();
        const enrolled = await LocalAuthentication.isEnrolledAsync();
        if (!hardware || !enrolled) {
          await supabase.auth.signOut();
          setUnlocking(false);
          setBooting(false);
          return;
        }
        const result = await LocalAuthentication.authenticateAsync({
          promptMessage: "Unlock CIU CRM",
          cancelLabel: "Use sign-in",
          disableDeviceFallback: false,
        });
        if (!result.success) {
          setUnlocking(false);
          setBooting(false);
          return;
        }
        setSession(data.session);
      } else if (data.session) {
        setSession(data.session);
      }
      setBooting(false);
    }
    void start();
    // Do not mirror INITIAL_SESSION into React state here: that would bypass
    // the biometric gate on app launch. Startup explicitly unlocks the saved
    // session above; this listener only clears a session after a real sign-out.
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") setSession(null);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [loadData]);

  useEffect(() => {
    if (session?.user.id) void loadData(session.user.id);
  }, [session?.user.id, loadData]);

  useEffect(() => {
    const openDestination = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const destination = response.notification.request.content.data?.screen;
      if (destination === "Leads" || destination === "Tasks") {
        setTab(destination);
      }
    };

    const subscription = Notifications.addNotificationResponseReceivedListener(openDestination);
    void Notifications.getLastNotificationResponseAsync().then(openDestination);
    return () => subscription.remove();
  }, []);

  async function signIn() {
    if (!email.trim() || !password) {
      Alert.alert("Sign in", "Enter your CIU CRM email and password.");
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (error || !data.session) {
      Alert.alert("Unable to sign in", error?.message || "Please try again.");
      return;
    }
    setSession(data.session);
    setPassword("");
    Alert.alert(
      "Secure your CIU CRM",
      "Would you like to enable fingerprint or Face ID for quicker, secure access next time?",
      [
        { text: "Not now", style: "cancel" },
        { text: "Enable biometrics", onPress: () => { void enableBiometrics(); } },
      ]
    );
  }

  async function enableBiometrics() {
    const hardware = await LocalAuthentication.hasHardwareAsync();
    const enrolled = await LocalAuthentication.isEnrolledAsync();
    if (!hardware || !enrolled) {
      Alert.alert("Biometrics unavailable", "Set up fingerprint or Face ID in your phone's security settings first.");
      return;
    }
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: "Confirm your identity to enable biometric unlock",
      disableDeviceFallback: false,
    });
    if (!result.success) return;
    await SecureStore.setItemAsync("ciu_biometric_enabled", "true");
    setBiometricEnabled(true);
    Alert.alert("Biometric unlock enabled", "Next time you open CIU CRM, verify with your device security.");
  }

  async function disableBiometrics() {
    await SecureStore.deleteItemAsync("ciu_biometric_enabled");
    setBiometricEnabled(false);
    Alert.alert("Biometric unlock disabled", "Your CRM session will no longer require fingerprint or Face ID on app launch.");
  }

  async function enableNotifications() {
    if (!session) return;
    const result = await registerForPushNotifications(session.user.id);
    setNotice(result.message);
    if (result.ok) {
      await SecureStore.setItemAsync("ciu_notifications_enabled", "true");
      setNotificationsEnabled(true);
      Alert.alert("Notifications", result.message);
    } else {
      Alert.alert("Notifications need setup", result.message);
    }
  }

  async function disableNotifications() {
    if (!session) return;
    const result = await unregisterForPushNotifications(session.user.id);
    setNotice(result.message);
    if (result.ok) {
      await SecureStore.deleteItemAsync("ciu_notifications_enabled");
      setNotificationsEnabled(false);
    }
    Alert.alert("Notifications", result.message);
  }

  async function signOut() {
    await supabase.auth.signOut();
    setSession(null);
    setTab("Home");
    setLeads([]);
    setTasks([]);
  }

  async function completeTask(task: Task) {
    if (task.status === "completed" || task.status === "cancelled") return;
    const { error } = await supabase.from("tasks").update({
      status: "completed",
      completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", task.id);
    if (error) {
      Alert.alert("Could not update task", error.message);
      return;
    }
    setTasks(current => current.map(item => item.id === task.id ? { ...item, status: "completed" } : item));
  }

  const activeTasks = useMemo(
    () => tasks.filter(task => !["completed", "cancelled"].includes(task.status)),
    [tasks]
  );
  const overdueTasks = useMemo(
    () => activeTasks.filter(task => task.due_at && new Date(task.due_at).getTime() < Date.now()),
    [activeTasks]
  );
  const filteredLeads = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return leads;
    return leads.filter(lead =>
      [lead.name, lead.phone, lead.email, lead.ciu_number, lead.product_service]
        .some(value => (value || "").toLowerCase().includes(term))
    );
  }, [leads, search]);

  if (booting || unlocking) {
    return <SafeAreaView style={styles.center}><StatusBar barStyle="dark-content" /><ActivityIndicator size="large" color={GREEN} /><Text style={styles.muted}>{unlocking ? "Waiting for biometric verification…" : "Loading CIU CRM…"}</Text></SafeAreaView>;
  }

  if (!session) {
    return (
      <SafeAreaView style={styles.screen}>
        <StatusBar barStyle="light-content" />
        <ImageBackground source={loginBackground ? { uri: loginBackground } : undefined} imageStyle={styles.loginBackgroundImage} style={styles.loginWrap}>
        <KeyboardAvoidingView style={styles.loginInner} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={styles.loginBrand}>
            <View style={styles.logo}>
              {loginLogo ? (
                <Image
                  source={{ uri: loginLogo }}
                  style={styles.logoImage}
                  resizeMode="contain"
                  onError={(event) => {
                    console.warn("CIU logo image failed to render", event.nativeEvent.error);
                    setNotice("Using the bundled CIU logo because the settings image could not be displayed.");
                    setLoginLogo(null);
                  }}
                />
              ) : (
                <Image
                  source={require("./assets/ciu-logo.png")}
                  style={styles.logoImage}
                  resizeMode="contain"
                  accessibilityLabel="Clarke International University logo"
                />
              )}
            </View>
            <Text style={styles.loginTitle}>CIU CRM</Text>
            <Text style={styles.loginSub}>Clarke International University</Text>
          </View>
          <View style={styles.loginCard}>
            <Text style={styles.heading}>Welcome back</Text>
            <Text style={styles.muted}>Sign in with your existing CRM account.</Text>
            {notice ? <Text style={styles.loginNotice}>{notice}</Text> : null}
            <Text style={styles.label}>Email address</Text>
            <TextInput autoCapitalize="none" keyboardType="email-address" autoComplete="email" value={email} onChangeText={setEmail} placeholder="name@ciu.ac.ug" style={styles.input} accessibilityLabel="Email address" />
            <Text style={styles.label}>Password</Text>
            <TextInput secureTextEntry value={password} onChangeText={setPassword} placeholder="Enter your password" style={styles.input} accessibilityLabel="Password" />
            <Pressable style={[styles.primaryButton, busy && styles.disabled]} onPress={signIn} disabled={busy}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Sign in securely</Text>}
            </Pressable>
            <Text style={styles.smallNote}>Your existing CIU CRM access rules apply. Contact your CRM administrator if you cannot sign in.</Text>
          </View>
        </KeyboardAvoidingView>
        </ImageBackground>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.topbar}>
        <View><Text style={styles.eyebrow}>CLARKE INTERNATIONAL UNIVERSITY</Text><Text style={styles.topTitle}>Hello{profile.full_name ? ", " + profile.full_name.split(" ")[0] : ""}</Text></View>
        <View style={styles.avatar}><Text style={styles.avatarText}>{(profile.full_name || "CIU").split(" ").map(part => part[0]).slice(0,2).join("").toUpperCase()}</Text></View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {([
          ...(getEffectiveModules(profile.role, profile.module_permissions).includes("dashboard") ? ["Home" as Tab] : []),
          ...(getEffectiveModules(profile.role, profile.module_permissions).includes("leads") ? ["Leads" as Tab] : []),
          ...(getEffectiveModules(profile.role, profile.module_permissions).includes("tasks") ? ["Tasks" as Tab] : []),
          ...(getEffectiveModules(profile.role, profile.module_permissions).includes("call_centre") ? ["Calls" as Tab] : []),
          ...(getEffectiveModules(profile.role, profile.module_permissions).includes("whatsapp") ? ["WhatsApp" as Tab] : []),
          "Settings" as Tab,
        ]).map(item => (
          <Pressable key={item} onPress={() => { setTab(item); setSearch(""); }} style={[styles.tab, tab === item && styles.tabActive]}>
            <Text style={[styles.tabText, tab === item && styles.tabTextActive]}>{item}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {notice ? <Pressable style={styles.notice} onPress={() => setNotice("")}><Text style={styles.noticeText}>{notice}  ×</Text></Pressable> : null}
      {loadingData ? <View style={styles.centerContent}><ActivityIndicator size="large" color={GREEN} /><Text style={styles.muted}>Syncing your CRM…</Text></View> : null}
      {!loadingData && tab === "Home" ? (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.sectionTitle}>Your recruitment overview</Text>
          <Text style={styles.muted}>Live data available to your signed-in CRM account.</Text>
          <View style={styles.metricGrid}>
            <Metric label="Leads loaded" value={String(leads.length)} />
            <Metric label="Open tasks" value={String(activeTasks.length)} />
            <Metric label="Overdue tasks" value={String(overdueTasks.length)} />
            <Metric label="Completed tasks" value={String(tasks.filter(task => task.status === "completed").length)} />
            <Metric label="Recent calls" value={String(interactions.filter(item => item.channel.toLowerCase().includes("call")).length)} />
            <Metric label="Recent WhatsApp" value={String(interactions.filter(item => item.channel.toLowerCase().includes("whatsapp")).length)} />
          </View>
          <View style={styles.panel}>
            <View style={styles.panelHead}><Text style={styles.panelTitle}>Upcoming tasks</Text><Pressable onPress={() => setTab("Tasks")}><Text style={styles.link}>View all</Text></Pressable></View>
            {activeTasks.slice(0,4).map(task => <TaskRow key={task.id} task={task} onComplete={completeTask} />)}
            {!activeTasks.length ? <Text style={styles.empty}>No open tasks found.</Text> : null}
          </View>
          <View style={styles.panel}>
            <View style={styles.panelHead}><Text style={styles.panelTitle}>Recent leads</Text><Pressable onPress={() => setTab("Leads")}><Text style={styles.link}>View all</Text></Pressable></View>
            {leads.slice(0,4).map(lead => <LeadRow key={lead.id} lead={lead} />)}
            {!leads.length ? <Text style={styles.empty}>No leads found for this account.</Text> : null}
          </View>
          <Pressable style={styles.refreshButton} onPress={() => session && loadData(session.user.id)}><Text style={styles.refreshText}>↻  Refresh CRM data</Text></Pressable>
        </ScrollView>
      ) : null}
      {!loadingData && tab === "Leads" ? (
        <View style={styles.flex}>
          <View style={styles.searchWrap}><TextInput value={search} onChangeText={setSearch} placeholder="Search name, phone, email or course" style={styles.searchInput} accessibilityLabel="Search leads" /><Text style={styles.resultCount}>{filteredLeads.length}</Text></View>
          <FlatList data={filteredLeads} keyExtractor={item => item.id} contentContainerStyle={styles.listContent} renderItem={({item}) => <LeadRow lead={item} />} ListEmptyComponent={<Text style={styles.empty}>No leads match your search.</Text>} />
        </View>
      ) : null}
      {!loadingData && tab === "Tasks" ? (
        <FlatList data={tasks} keyExtractor={item => item.id} contentContainerStyle={styles.listContent} renderItem={({item}) => <TaskRow task={item} onComplete={completeTask} />} ListEmptyComponent={<Text style={styles.empty}>No tasks found for this account.</Text>} />
      ) : null}
      {!loadingData && (tab === "Calls" || tab === "WhatsApp") ? (
        <FlatList
          data={interactions.filter(item => tab === "Calls" ? item.channel.toLowerCase().includes("call") : item.channel.toLowerCase().includes("whatsapp"))}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.listContent}
          renderItem={({item}) => <InteractionRow interaction={item} />}
          ListEmptyComponent={<Text style={styles.empty}>No {tab === "Calls" ? "incoming call" : "incoming WhatsApp"} inquiries found.</Text>}
        />
      ) : null}
      {!loadingData && tab === "Settings" ? (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.panel}><Text style={styles.panelTitle}>Account</Text><Text style={styles.accountName}>{profile.full_name || session.user.email}</Text><Text style={styles.muted}>{profile.role || "CRM user"}</Text><Text style={styles.smallNote}>Signed in as {session.user.email}</Text></View>
          <View style={styles.panel}><Text style={styles.panelTitle}>Device security</Text><Text style={styles.muted}>Use the phone's fingerprint reader or Face ID to unlock this saved session.</Text>{!biometricEnabled ? <Pressable style={styles.primaryButton} onPress={enableBiometrics}><Text style={styles.primaryButtonText}>Enable fingerprint / Face ID</Text></Pressable> : <><Text style={styles.successText}>Biometric unlock is enabled on this device.</Text><Pressable style={styles.secondaryButton} onPress={disableBiometrics}><Text style={styles.secondaryButtonText}>Disable biometric unlock</Text></Pressable></>}</View>
          <View style={styles.panel}><Text style={styles.panelTitle}>Notifications</Text><Text style={styles.muted}>Allow CIU CRM to send task and recruitment alerts to this device.</Text>{!notificationsEnabled ? <Pressable style={styles.primaryButton} onPress={enableNotifications}><Text style={styles.primaryButtonText}>Enable push notifications</Text></Pressable> : <><Text style={styles.successText}>Push notifications are enabled for this device.</Text><Pressable style={styles.secondaryButton} onPress={disableNotifications}><Text style={styles.secondaryButtonText}>Disable notifications on this device</Text></Pressable></>}</View>
          <Pressable style={styles.signOutButton} onPress={signOut}><Text style={styles.signOutText}>Sign out</Text></Pressable>
        </ScrollView>
      ) : null}
      <View style={styles.bottomNote}><Text style={styles.bottomNoteText}>CIU CRM · Secure mobile access</Text></View>
    </SafeAreaView>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>;
}

function LeadRow({ lead }: { lead: Lead }) {
  return <View style={styles.rowCard}><View style={styles.rowMain}><Text style={styles.rowTitle}>{lead.name || "Unnamed lead"}</Text><Text style={styles.rowSub}>{lead.ciu_number || "No CIU number"}{lead.product_service ? " · " + lead.product_service : ""}</Text><Text style={styles.rowSub}>{lead.phone || lead.email || "No contact details"}</Text></View><View style={styles.statusPill}><Text style={styles.statusText}>{lead.follow_up_status || lead.status || "Pending"}</Text></View></View>;
}

function InteractionRow({ interaction }: { interaction: Interaction }) {
  const date = interaction.contacted_at
    ? new Date(interaction.contacted_at).toLocaleString("en-UG", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
    : "Date unavailable";
  return (
    <View style={styles.rowCard}>
      <View style={styles.rowMain}>
        <Text style={styles.rowTitle}>{interaction.reason || "Student inquiry"}</Text>
        <Text style={styles.rowSub}>{date} · {(interaction.response || "pending").replace(/_/g, " ")}</Text>
        <Text style={styles.rowSub}>Outcome: {(interaction.outcome || "in progress").replace(/_/g, " ")}</Text>
        {interaction.notes ? <Text style={styles.interactionNotes} numberOfLines={3}>{interaction.notes}</Text> : null}
        {interaction.follow_up_at ? <Text style={styles.rowSub}>Follow-up: {new Date(interaction.follow_up_at).toLocaleString("en-UG", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</Text> : null}
      </View>
      <View style={styles.statusPill}><Text style={styles.statusText}>{interaction.channel.toLowerCase().includes("whatsapp") ? "WhatsApp" : "Incoming call"}</Text></View>
    </View>
  );
}

function TaskRow({ task, onComplete }: { task: Task; onComplete: (task: Task) => void }) {
  const closed = ["completed", "cancelled"].includes(task.status);
  return <View style={styles.rowCard}><View style={styles.rowMain}><Text style={styles.rowTitle}>{task.title}</Text><Text style={styles.rowSub}>{task.task_type || "Task"} · {task.due_at ? new Date(task.due_at).toLocaleString("en-UG", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "No due date"}</Text><Text style={styles.rowSub}>{task.priority ? "Priority: " + task.priority : "Standard priority"} · {task.status.replace("_", " ")}</Text></View>{!closed ? <Pressable style={styles.doneButton} onPress={() => onComplete(task)}><Text style={styles.doneButtonText}>Done</Text></Pressable> : null}</View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f5f8f6" },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#f5f8f6", gap: 12 },
  centerContent: { padding: 28, alignItems: "center", gap: 12 },
  loginWrap: { flex: 1, justifyContent: "center", padding: 22, backgroundColor: GREEN_DARK },
  loginInner: { flex: 1, justifyContent: "center" },
  loginBackgroundImage: { opacity: 0.38 },
  loginBrand: { alignItems: "center", marginBottom: 26 },
  logoImage: { width: "100%", height: "100%" },
  logoFallback: { color: GREEN_DARK, fontSize: 25, fontWeight: "900" },
  logo: { width: 96, height: 96, borderRadius: 22, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", overflow: "hidden", marginBottom: 14, padding: 2 },
  loginTitle: { color: "#fff", fontWeight: "900", fontSize: 30 },
  loginSub: { color: "#d7f2e3", fontSize: 13, marginTop: 6 },
  loginCard: { backgroundColor: "#fff", padding: 22, borderRadius: 22, gap: 11 },
  heading: { color: INK, fontWeight: "800", fontSize: 22 },
  label: { color: INK, fontWeight: "700", fontSize: 13, marginTop: 3 },
  input: { borderWidth: 1, borderColor: LINE, backgroundColor: "#fff", borderRadius: 12, minHeight: 48, paddingHorizontal: 13, color: INK },
  primaryButton: { minHeight: 48, backgroundColor: GREEN, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 14, marginTop: 8 },
  primaryButtonText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  disabled: { opacity: 0.55 },
  muted: { color: MUTED, fontSize: 13, lineHeight: 19 },
  smallNote: { color: MUTED, fontSize: 11, lineHeight: 16, marginTop: 8 },
  loginNotice: { color: "#a42d2d", fontSize: 12, lineHeight: 17, backgroundColor: "#fff0f0", borderRadius: 9, padding: 10 },
  topbar: { backgroundColor: "#fff", paddingHorizontal: 18, paddingTop: 12, paddingBottom: 16, flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 1, borderBottomColor: LINE },
  eyebrow: { color: GREEN, fontWeight: "800", fontSize: 9, letterSpacing: 1 },
  topTitle: { color: INK, fontWeight: "900", fontSize: 23, marginTop: 5 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: GREEN_PALE, alignItems: "center", justifyContent: "center" },
  avatarText: { color: GREEN_DARK, fontWeight: "900" },
  tabs: { flexDirection: "row", paddingHorizontal: 8, paddingVertical: 8, backgroundColor: "#fff", gap: 4 },
  tab: { minWidth: 72, paddingHorizontal: 8, minHeight: 44, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  tabActive: { backgroundColor: GREEN_PALE },
  tabText: { color: MUTED, fontWeight: "700", fontSize: 12 },
  tabTextActive: { color: GREEN_DARK },
  content: { padding: 16, gap: 14, paddingBottom: 26 },
  sectionTitle: { fontSize: 19, color: INK, fontWeight: "900" },
  metricGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metric: { width: "48%", flexGrow: 1, minHeight: 95, backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: LINE, padding: 15, justifyContent: "center" },
  metricValue: { fontSize: 27, fontWeight: "900", color: GREEN_DARK },
  metricLabel: { color: MUTED, fontSize: 12, marginTop: 5 },
  panel: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: LINE, padding: 15, gap: 11 },
  panelHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  panelTitle: { color: INK, fontWeight: "900", fontSize: 16 },
  link: { color: GREEN, fontWeight: "800", fontSize: 12 },
  empty: { color: MUTED, textAlign: "center", padding: 24, fontSize: 13 },
  rowCard: { backgroundColor: "#fff", borderWidth: 1, borderColor: LINE, borderRadius: 14, padding: 13, marginBottom: 9, flexDirection: "row", alignItems: "center", gap: 10 },
  rowMain: { flex: 1, gap: 4 },
  rowTitle: { color: INK, fontWeight: "800", fontSize: 14 },
  rowSub: { color: MUTED, fontSize: 11, lineHeight: 15 },
  interactionNotes: { color: INK, fontSize: 12, lineHeight: 17, marginTop: 4 },
  statusPill: { backgroundColor: GREEN_PALE, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 20, maxWidth: 120 },
  statusText: { color: GREEN_DARK, fontSize: 10, fontWeight: "800" },
  doneButton: { backgroundColor: GREEN, paddingHorizontal: 12, minHeight: 42, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  doneButtonText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  listContent: { padding: 14, paddingBottom: 24 },
  searchWrap: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, backgroundColor: "#fff", borderBottomWidth: 1, borderColor: LINE },
  searchInput: { flex: 1, borderWidth: 1, borderColor: LINE, borderRadius: 11, paddingHorizontal: 12, minHeight: 44 },
  resultCount: { color: GREEN_DARK, fontWeight: "900" },
  notice: { margin: 10, backgroundColor: "#fff7db", padding: 11, borderRadius: 10 },
  noticeText: { color: "#72570a", fontSize: 12 },
  accountName: { color: INK, fontSize: 18, fontWeight: "800" },
  successText: { color: GREEN, fontSize: 12, fontWeight: "700", marginTop: 7 },
  secondaryButton: { minHeight: 44, borderRadius: 11, borderWidth: 1, borderColor: LINE, alignItems: "center", justifyContent: "center", backgroundColor: "#fff", paddingHorizontal: 12, marginTop: 8 },
  secondaryButtonText: { color: GREEN_DARK, fontWeight: "800", fontSize: 12 },
  signOutButton: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: "#d9b7b7", alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  signOutText: { color: "#a42d2d", fontWeight: "800" },
  refreshButton: { borderWidth: 1, borderColor: LINE, backgroundColor: "#fff", minHeight: 46, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  refreshText: { color: GREEN_DARK, fontWeight: "800" },
  bottomNote: { alignItems: "center", paddingVertical: 8, backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: LINE },
  bottomNoteText: { color: MUTED, fontSize: 10 },
});