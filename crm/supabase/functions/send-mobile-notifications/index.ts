import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type QueueItem = {
  id: string;
  user_id: string;
  title: string;
  body: string;
  payload: Record<string, unknown>;
  attempts: number;
};

type ExpoTicket = {
  status: "ok" | "error";
  id?: string;
  message?: string;
  details?: { error?: string };
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return json({ error: "POST required" }, 405);
  }

  const providedSecret = request.headers.get("authorization")?.replace(/^Bearer\\s+/i, "");
  if (!providedSecret) return json({ error: "Unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return json({ error: "Server configuration missing" }, 500);
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // The high-entropy scheduler secret lives only in Supabase Vault.
  const { data: secretIsValid, error: secretError } = await supabase.rpc(
    "verify_mobile_push_cron_secret",
    { p_secret: providedSecret },
  );
  if (secretError || secretIsValid !== true) {
    return json({ error: "Unauthorized" }, 401);
  }

  const { data: queue, error: claimError } = await supabase.rpc(
    "claim_mobile_notification_batch",
    { p_limit: 100 },
  );
  if (claimError) {
    console.error("Unable to claim notification batch", claimError.message);
    return json({ error: "Unable to claim notification batch" }, 500);
  }

  const items = (queue || []) as QueueItem[];
  if (!items.length) return json({ processed: 0, sent: 0, failed: 0 });

  const userIds = [...new Set(items.map((item) => item.user_id))];
  const { data: tokens, error: tokenError } = await supabase
    .from("mobile_push_tokens")
    .select("user_id, expo_push_token")
    .in("user_id", userIds);

  if (tokenError) {
    await supabase.from("mobile_notification_queue")
      .update({ status: "queued", last_error: "Could not load device tokens", available_at: new Date(Date.now() + 60_000).toISOString() })
      .in("id", items.map((item) => item.id));
    return json({ error: "Unable to load device tokens" }, 500);
  }

  const tokenMap = new Map<string, string[]>();
  for (const token of tokens || []) {
    const current = tokenMap.get(token.user_id) || [];
    current.push(token.expo_push_token);
    tokenMap.set(token.user_id, current);
  }

  const messages: Array<Record<string, unknown> & { to: string; _queueId: string; _userId: string }> = [];
  const noDevice: string[] = [];
  for (const item of items) {
    const userTokens = tokenMap.get(item.user_id) || [];
    if (!userTokens.length) {
      noDevice.push(item.id);
      continue;
    }
    for (const token of userTokens) {
      messages.push({
        to: token,
        sound: "default",
        title: item.title,
        body: item.body,
        data: item.payload || {},
        priority: "high",
        _queueId: item.id,
        _userId: item.user_id,
      });
    }
  }

  if (noDevice.length) {
    await supabase.from("mobile_notification_queue")
      .update({ status: "sent", sent_at: new Date().toISOString(), last_error: "No registered mobile device; skipped" })
      .in("id", noDevice);
  }

  let sent = noDevice.length;
  let failed = 0;
  const chunks: typeof messages[] = [];
  for (let i = 0; i < messages.length; i += 100) chunks.push(messages.slice(i, i + 100));

  for (const chunk of chunks) {
    const expoMessages = chunk.map(({ _queueId: _q, _userId: _u, ...message }) => message);
    try {
      const response = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(expoMessages),
      });
      if (!response.ok) throw new Error(`Expo push endpoint returned ${response.status}`);
      const result = await response.json();
      const tickets = (result.data || []) as ExpoTicket[];
      const queueState = new Map<string, { ok: boolean; error?: string }>();
      chunk.forEach((message, index) => {
        const ticket = tickets[index];
        const previous = queueState.get(message._queueId);
        const ok = ticket?.status === "ok";
        if (!previous || !ok) {
          queueState.set(message._queueId, {
            ok: (previous?.ok ?? true) && ok,
            error: ok ? previous?.error : ticket?.message || ticket?.details?.error || "Push delivery rejected",
          });
        }
      });

      for (const [id, state] of queueState) {
        const item = items.find((candidate) => candidate.id === id);
        if (state.ok) {
          await supabase.from("mobile_notification_queue")
            .update({ status: "sent", sent_at: new Date().toISOString(), last_error: null })
            .eq("id", id);
          sent++;
        } else if (item && item.attempts < 5) {
          await supabase.from("mobile_notification_queue")
            .update({ status: "queued", last_error: state.error || "Push failed", available_at: new Date(Date.now() + item.attempts * 60_000).toISOString() })
            .eq("id", id);
          failed++;
        } else {
          await supabase.from("mobile_notification_queue")
            .update({ status: "failed", last_error: state.error || "Push failed" })
            .eq("id", id);
          failed++;
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown push service error";
      const affectedQueueIds = [...new Set(chunk.map((message) => message._queueId))];
      for (const id of affectedQueueIds) {
        const item = items.find((candidate) => candidate.id === id);
        if (item && item.attempts < 5) {
          await supabase.from("mobile_notification_queue")
            .update({ status: "queued", last_error: message, available_at: new Date(Date.now() + item.attempts * 60_000).toISOString() })
            .eq("id", id);
        } else {
          await supabase.from("mobile_notification_queue")
            .update({ status: "failed", last_error: message })
            .eq("id", id);
        }
      }
      failed += affectedQueueIds.length;
    }
  }

  return json({ processed: items.length, sent, failed });
});

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}