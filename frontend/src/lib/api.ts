// Typed data access for the tracker and jobs feed. Every call goes straight to
// Supabase with the signed-in user's session; row-level security does the scoping.
import { createClient } from "./supabase/client";
import {
  toApplication,
  toDiscoveredJob,
  toTransition,
  statusToDb,
  workModelToDb,
} from "./mappers";
import {
  Application,
  ApplicationStatus,
  ApplicationStateTransition,
  ApplicationTask,
  ApplicationContact,
  ApplicationNote,
  DiscoveredJob,
  Profile,
} from "../types";
import type { ImportRow } from "./csv";
import { appliedAtOnCreate, moveTo } from "./application-lifecycle";
import type { Database } from "./supabase/database.types";

const supabase = () => createClient();

function unwrap<T>(result: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  if (result.data == null) throw new Error(`${what}: no data returned`);
  return result.data;
}

/** Today in the user's own timezone as YYYY-MM-DD (toISOString would give UTC, i.e. tomorrow on Canadian evenings). */
const localToday = () => new Date().toLocaleDateString("en-CA");

// Every column but kit, which can be large and only the apply kit and the extension read.
const APPLICATION_SELECT =
  "id, user_id, job_id, company_name, role_title, location, work_model, status, position, job_url, salary_text, description, applied_at, deadline_at, follow_up_at, created_at, updated_at, application_tasks(is_completed, due_date), application_contacts(count), application_notes(count), jobs(company_domain)";

// -----------------------------------------------------------------------------
// Applications
// -----------------------------------------------------------------------------

export async function fetchApplications(): Promise<Application[]> {
  const rows = unwrap(
    await supabase()
      .from("applications")
      .select(APPLICATION_SELECT)
      .order("position")
      .order("updated_at", { ascending: false }),
    "Failed to load applications"
  );
  return rows.map(toApplication);
}

/** Ids of applications that have at least one submission receipt. */
export async function fetchReceiptApplicationIds(): Promise<string[]> {
  const rows = unwrap(await supabase().from("application_submissions").select("application_id"), "Failed to load receipts");
  return [...new Set(rows.map((r) => r.application_id))];
}

export async function fetchApplication(id: string): Promise<Application> {
  const row = unwrap(
    await supabase().from("applications").select(APPLICATION_SELECT).eq("id", id).single(),
    "Failed to load application"
  );
  return toApplication(row);
}

export async function createApplication(payload: {
  company_name: string;
  role_title: string;
  status?: string;
  salary_range?: string | null;
  job_location?: string;
  work_model?: "REMOTE" | "HYBRID" | "ONSITE";
  job_id?: string;
  job_url?: string;
  deadline_at?: string | null;
  follow_up_at?: string | null;
  description?: string;
  position?: number;
}): Promise<Application> {
  const status = statusToDb(payload.status ?? "WISHLIST");
  const row = unwrap(
    await supabase()
      .from("applications")
      .insert({
        company_name: payload.company_name,
        role_title: payload.role_title,
        status,
        salary_text: payload.salary_range || null,
        location: payload.job_location || null,
        work_model: workModelToDb(payload.work_model),
        job_id: payload.job_id ?? null,
        job_url: payload.job_url ?? null,
        applied_at: appliedAtOnCreate(status, localToday()),
        deadline_at: payload.deadline_at || null,
        follow_up_at: payload.follow_up_at || null,
        description: payload.description || null,
        ...(payload.position !== undefined ? { position: payload.position } : {}),
      })
      .select(APPLICATION_SELECT)
      .single(),
    "Failed to create application"
  );
  return toApplication(row);
}

export async function deleteApplication(id: string): Promise<void> {
  const { error } = await supabase().from("applications").delete().eq("id", id);
  if (error) throw new Error(`Failed to delete application: ${error.message}`);
}

/**
 * Move a card to a column and position. Status history rows are written by a database
 * trigger, so this is the only call a move makes.
 */
export async function moveApplication(
  id: string,
  toStatus: ApplicationStatus | string,
  position?: number
): Promise<Application> {
  const status = statusToDb(toStatus);
  const patch: { status: typeof status; position?: number } = { status };
  if (position !== undefined) patch.position = position;
  const row = unwrap(
    await supabase().from("applications").update(patch).eq("id", id).select(APPLICATION_SELECT).single(),
    "Failed to move application"
  );
  const { applied_at } = moveTo(row, status, localToday());
  if (applied_at) return updateApplication(id, { applied_at });
  return toApplication(row);
}

export const updateApplicationStatus = (id: string, toStatus: ApplicationStatus | string) =>
  moveApplication(id, toStatus);

export type ApplicationPatch = Partial<{
  company_name: string;
  role_title: string;
  location: string | null;
  work_model: "REMOTE" | "HYBRID" | "ONSITE" | null;
  salary_text: string | null;
  job_url: string | null;
  description: string | null;
  applied_at: string | null;
  deadline_at: string | null;
  follow_up_at: string | null;
}>;

export async function updateApplication(id: string, patch: ApplicationPatch): Promise<Application> {
  const { work_model, ...rest } = patch;
  const row = unwrap(
    await supabase()
      .from("applications")
      .update({ ...rest, ...(work_model !== undefined ? { work_model: workModelToDb(work_model) } : {}) })
      .eq("id", id)
      .select(APPLICATION_SELECT)
      .single(),
    "Failed to save application"
  );
  return toApplication(row);
}

export async function importApplications(rows: ImportRow[]): Promise<number> {
  const client = supabase();
  let inserted = 0;
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200).map((r, j) => ({
      company_name: r.company_name,
      role_title: r.role_title,
      status: statusToDb(r.status),
      location: r.job_location ?? null,
      work_model: workModelToDb(r.work_model),
      applied_at: r.applied_at ?? appliedAtOnCreate(statusToDb(r.status), localToday()),
      deadline_at: r.deadline_at ?? null,
      follow_up_at: r.follow_up_at ?? null,
      salary_text: r.salary_range ?? null,
      job_url: r.job_url ?? null,
      position: -(i + j + 1),
    }));
    const { error, count } = await client.from("applications").insert(chunk, { count: "exact" });
    if (error) throw new Error(`Import stopped after ${inserted} rows: ${error.message}`);
    inserted += count ?? chunk.length;
  }
  return inserted;
}

/** Every status change across the user's applications, oldest first (for insights). */
export async function fetchAllTransitions(): Promise<ApplicationStateTransition[]> {
  const rows = unwrap(
    await supabase()
      .from("application_state_transitions")
      .select("*")
      .order("transitioned_at")
      .limit(10_000),
    "Failed to load status history"
  );
  return rows.map(toTransition);
}

export async function fetchTransitions(applicationId: string): Promise<ApplicationStateTransition[]> {
  const rows = unwrap(
    await supabase()
      .from("application_state_transitions")
      .select("*")
      .eq("application_id", applicationId)
      .order("transitioned_at"),
    "Failed to load status history"
  );
  return rows.map(toTransition);
}

// -----------------------------------------------------------------------------
// Tasks, contacts, notes
// -----------------------------------------------------------------------------

export async function fetchTasks(applicationId: string): Promise<ApplicationTask[]> {
  return unwrap(
    await supabase()
      .from("application_tasks")
      .select("*")
      .eq("application_id", applicationId)
      .order("created_at"),
    "Failed to load tasks"
  );
}

export async function createTask(
  applicationId: string,
  title: string,
  dueDate?: string
): Promise<ApplicationTask> {
  return unwrap(
    await supabase()
      .from("application_tasks")
      .insert({ application_id: applicationId, title, due_date: dueDate || null })
      .select()
      .single(),
    "Failed to create task"
  );
}

export async function toggleTask(taskId: string, isCompleted: boolean): Promise<void> {
  const { error } = await supabase()
    .from("application_tasks")
    .update({ is_completed: isCompleted })
    .eq("id", taskId);
  if (error) throw new Error(`Failed to update task: ${error.message}`);
}

export async function deleteTask(taskId: string): Promise<void> {
  const { error } = await supabase().from("application_tasks").delete().eq("id", taskId);
  if (error) throw new Error(`Failed to delete task: ${error.message}`);
}

export async function fetchContacts(applicationId: string): Promise<ApplicationContact[]> {
  return unwrap(
    await supabase()
      .from("application_contacts")
      .select("*")
      .eq("application_id", applicationId)
      .order("created_at"),
    "Failed to load contacts"
  );
}

export async function createContact(
  applicationId: string,
  contact: {
    name: string;
    role_title?: string;
    email?: string;
    phone?: string;
    linkedin_url?: string;
    notes?: string;
  }
): Promise<ApplicationContact> {
  return unwrap(
    await supabase()
      .from("application_contacts")
      .insert({ application_id: applicationId, ...contact })
      .select()
      .single(),
    "Failed to create contact"
  );
}

export async function deleteContact(contactId: string): Promise<void> {
  const { error } = await supabase().from("application_contacts").delete().eq("id", contactId);
  if (error) throw new Error(`Failed to delete contact: ${error.message}`);
}

export async function fetchNotes(applicationId: string): Promise<ApplicationNote[]> {
  const rows = unwrap(
    await supabase()
      .from("application_notes")
      .select("*")
      .eq("application_id", applicationId)
      .order("created_at", { ascending: false }),
    "Failed to load notes"
  );
  return rows.map((n) => ({ ...n, title: n.title ?? "" }));
}

export async function createNote(
  applicationId: string,
  note: { title: string; content: string }
): Promise<ApplicationNote> {
  const row = unwrap(
    await supabase()
      .from("application_notes")
      .insert({ application_id: applicationId, title: note.title || null, content: note.content })
      .select()
      .single(),
    "Failed to create note"
  );
  return { ...row, title: row.title ?? "" };
}

export async function deleteNote(noteId: string): Promise<void> {
  const { error } = await supabase().from("application_notes").delete().eq("id", noteId);
  if (error) throw new Error(`Failed to delete note: ${error.message}`);
}

// -----------------------------------------------------------------------------
// Jobs feed (public)
// -----------------------------------------------------------------------------

export async function fetchDiscoveredJobs(): Promise<DiscoveredJob[]> {
  const rows = unwrap(
    await supabase()
      .from("jobs")
      .select("*")
      .eq("is_active", true)
      .order("posted_at", { ascending: false, nullsFirst: false })
      .limit(500),
    "Failed to load jobs"
  );
  return rows.map(toDiscoveredJob);
}

export async function hideJob(jobId: string): Promise<void> {
  const { error } = await supabase().from("job_hides").upsert({ job_id: jobId }, { ignoreDuplicates: true });
  if (error) throw new Error(`Couldn't hide this job: ${error.message}`);
}

export async function unhideJob(jobId: string): Promise<void> {
  const { error } = await supabase().from("job_hides").delete().eq("job_id", jobId);
  if (error) throw new Error(`Couldn't restore this job: ${error.message}`);
}

export type ReportReason = "expired" | "wrong_info" | "not_canada" | "not_student" | "duplicate" | "other";

export async function reportJob(jobId: string, reason: ReportReason, note: string): Promise<void> {
  const { error } = await supabase()
    .from("job_reports")
    .insert({ job_id: jobId, reason, note: note.trim() || null });
  if (error?.code === "23505") return; // already reported by this user
  if (error) throw new Error(`Couldn't send the report: ${error.message}`);
}

// -----------------------------------------------------------------------------
// Your data (PIPEDA: access and deletion)
// -----------------------------------------------------------------------------

/** Everything Trackr stores about the signed-in user, as one JSON document. */
export async function exportMyData() {
  const client = supabase();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) throw new Error("Not signed in");
  const [profile, applications, tasks, contacts, notes, history, feedback, hiddenJobs, jobReports, answers, receipts, resumeEntries, resumeBullets, subscription, apiTokens, pushDevices, referralAccount, referrals, signupSource, activity, memory, practice, flagOverrides, events, surveyResponse] = await Promise.all([
    client.from("profiles").select("*").maybeSingle(),
    client.from("applications").select("*").order("created_at"),
    client.from("application_tasks").select("*").order("created_at"),
    client.from("application_contacts").select("*").order("created_at"),
    client.from("application_notes").select("*").order("created_at"),
    client.from("application_state_transitions").select("*").order("transitioned_at"),
    client.from("feedback").select("*").order("created_at"),
    client.from("job_hides").select("*").order("created_at"),
    client.from("job_reports").select("*").order("created_at"),
    client.from("application_profiles").select("*").maybeSingle(),
    client.from("application_submissions").select("*").order("submitted_at"),
    client.from("resume_entries").select("*").order("created_at"),
    client.from("resume_bullets").select("*").order("created_at"),
    client.from("subscriptions").select("status, price_lookup_key, current_period_end, cancel_at_period_end").maybeSingle(),
    client.from("api_tokens").select("name, created_at, last_used_at").order("created_at"),
    client.from("push_subscriptions").select("endpoint, created_at").order("created_at"),
    client.from("referral_accounts").select("code, bonus_until").maybeSingle(),
    client.from("referrals").select("created_at, rewarded_at").order("created_at"),
    client.from("signup_sources").select("source, medium, campaign, referrer, landing, created_at").maybeSingle(),
    client.from("user_activity").select("day").order("day"),
    client.from("user_memory").select("fact, source, created_at").order("created_at"),
    client.from("practice_answers").select("answer, feedback, created_at, practice_questions(prompt)").order("created_at"),
    client.from("feature_flag_overrides").select("key, enabled"),
    client.from("events").select("name, props, created_at").order("created_at"),
    client.from("survey_responses").select("disappointment, main_benefit, improvement, who_benefits, created_at").maybeSingle(),
  ]);
  for (const r of [profile, applications, tasks, contacts, notes, history, feedback, hiddenJobs, jobReports, answers, receipts, resumeEntries, resumeBullets, subscription, apiTokens, pushDevices, referralAccount, referrals, signupSource, activity, memory, practice, flagOverrides, events, surveyResponse]) {
    if (r.error) throw new Error(`Export failed: ${r.error.message}`);
  }
  return {
    exported_at: new Date().toISOString(),
    account: { id: user.id, email: user.email, created_at: user.created_at },
    profile: profile.data,
    applications: applications.data,
    tasks: tasks.data,
    contacts: contacts.data,
    notes: notes.data,
    status_history: history.data,
    feedback: feedback.data,
    hidden_jobs: hiddenJobs.data,
    job_reports: jobReports.data,
    application_answers: answers.data,
    submission_receipts: receipts.data,
    resume_entries: resumeEntries.data,
    resume_bullets: resumeBullets.data,
    subscription: subscription.data,
    api_tokens: apiTokens.data,
    alert_devices: pushDevices.data,
    referral: referralAccount.data,
    friends_referred: referrals.data,
    signup_source: signupSource.data,
    active_days: activity.data?.map((a) => a.day),
    ai_memory: memory.data,
    practice_answers: practice.data,
    feature_flag_overrides: flagOverrides.data,
    events: events.data,
    survey_response: surveyResponse.data,
  };
}

// -----------------------------------------------------------------------------
// Profile
// -----------------------------------------------------------------------------

export async function fetchProfile(): Promise<Profile> {
  return unwrap(await supabase().from("profiles").select("*").single(), "Failed to load profile");
}

export async function updateProfile(
  patch: Partial<Pick<Profile, "full_name" | "school" | "grad_term" | "target_roles" | "target_provinces" | "feed_defaults" | "toured_at">> &
    Partial<Record<"email" | "phone" | "linkedin_url" | "github_url", string | null>>
): Promise<Profile> {
  const client = supabase();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) throw new Error("Not signed in");
  return unwrap(
    await client.from("profiles").update(patch).eq("id", user.id).select().single(),
    "Failed to save profile"
  );
}

/** Saves the browser's timezone so server-side callers (MCP, extension) stamp dates in the user's local time. */
export async function saveTimezone(userId: string): Promise<void> {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (timezone) await supabase().from("profiles").update({ timezone }).eq("id", userId).or(`timezone.is.null,timezone.neq.${timezone}`);
}

/** Saves the optional "how did you hear about us" answer (the database keeps the sign-up UTM tags). */
export async function setHeardFrom(heard: string): Promise<void> {
  const { error } = await supabase().rpc("set_heard_from", { p_heard_from: heard });
  if (error) throw new Error(`Failed to save: ${error.message}`);
}

// -----------------------------------------------------------------------------
// Application profile (answers every application form asks for)
// -----------------------------------------------------------------------------

export type ApplicationProfile = Database["public"]["Tables"]["application_profiles"]["Row"];
export type ApplicationProfilePatch = Database["public"]["Tables"]["application_profiles"]["Update"];

/** The signed-in user's application profile, or null before onboarding saved one. */
export async function fetchApplicationProfile(): Promise<ApplicationProfile | null> {
  const { data, error } = await supabase().from("application_profiles").select("*").maybeSingle();
  if (error) throw new Error(`Failed to load application profile: ${error.message}`);
  return data;
}

export async function saveApplicationProfile(patch: ApplicationProfilePatch): Promise<ApplicationProfile> {
  // The row's own bookkeeping columns come back on reads; never write them.
  const fields = { ...patch };
  delete fields.user_id;
  delete fields.created_at;
  delete fields.updated_at;
  return unwrap(
    await supabase().from("application_profiles").upsert(fields).select().single(),
    "Failed to save"
  );
}
