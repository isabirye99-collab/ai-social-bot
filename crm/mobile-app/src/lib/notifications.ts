import { Platform } from "react-native";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { supabase } from "./supabase";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function registerForPushNotifications(userId: string) {
  if (Platform.OS !== "ios" && Platform.OS !== "android") {
    return { ok: false, message: "Push notifications are supported in the Android and iOS mobile app." };
  }
  if (!Device.isDevice) {
    return { ok: false, message: "Push notifications require a physical device." };
  }

  const existing = await Notifications.getPermissionsAsync();
  let status = existing.status;
  if (status !== "granted") {
    const requested = await Notifications.requestPermissionsAsync();
    status = requested.status;
  }
  if (status !== "granted") {
    return { ok: false, message: "Notifications are disabled for CIU CRM." };
  }

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("ciu-crm-updates", {
      name: "CIU CRM updates",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#08734f",
    });
  }

  const projectId =
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID ||
    Constants.expoConfig?.extra?.eas?.projectId;

  if (!projectId || projectId === "SET_EAS_PROJECT_ID") {
    return { ok: false, message: "Push notifications need the app's EAS project ID to be configured." };
  }

  const tokenResult = await Notifications.getExpoPushTokenAsync({ projectId });
  const { error } = await supabase.from("mobile_push_tokens").upsert(
    {
      user_id: userId,
      expo_push_token: tokenResult.data,
      platform: Platform.OS,
      device_name: Device.deviceName || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,expo_push_token" }
  );

  if (error) {
    return { ok: false, message: "Push token could not be saved. Apply the mobile push-token migration and try again." };
  }
  return { ok: true, message: "Notifications are enabled on this device." };
}