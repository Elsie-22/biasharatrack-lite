/* =========================================================
   auth.js - powers login.html AND register.html
   ========================================================= */
"use strict";

const byId = (id) => document.getElementById(id);

/* ---------- Small helpers ---------- */
function showMessage(text, type = "error") {
  const box = byId("formMessage");
  box.textContent = text;                 // textContent (not innerHTML) = safe
  box.className = "form-message " + type;
  box.hidden = false;
}
function clearMessage() { byId("formMessage").hidden = true; }

function setLoading(isLoading, loadingText, normalText) {
  const btn = byId("submitBtn");
  btn.disabled = isLoading;
  btn.textContent = isLoading ? loadingText : normalText;
}

// Turn technical Supabase errors into messages a shop owner understands
function friendlyError(error) {
  const msg = String((error && error.message) || "").toLowerCase();
  if (msg.includes("invalid login"))        return "Wrong email or password. Please try again.";
  if (msg.includes("email not confirmed"))  return "Please confirm your email first. Check your inbox for our message.";
  if (msg.includes("already registered"))   return "An account with this email already exists. Try logging in.";
  if (msg.includes("rate limit"))           return "Too many attempts. Please wait a few minutes and try again.";
  if (msg.includes("password"))             return "Your password is too weak. Use at least 8 characters.";
  if (msg.includes("fetch") || msg.includes("network")) return "Cannot reach the server. Check your internet connection.";
  if (msg.includes("database error"))       return "We could not set up your business. Check the business name and try again.";
  return "Something went wrong. Please try again.";
}

const isValidEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
// Kenyan mobile: 07xx, 01xx, 2547xx, +2547xx ...
const isValidKenyanPhone = (v) => /^(?:\+?254|0)[17]\d{8}$/.test(v.replace(/[\s-]/g, ""));

/* ---------- On page load ---------- */
document.addEventListener("DOMContentLoaded", async () => {
  if (!isConfigured) {
    showMessage("Setup needed: open js/config.js and add your Supabase URL and anon key.");
    byId("submitBtn").disabled = true;
    return;
  }

  // Already logged in? Skip straight to the dashboard.
  const { data: { session } } = await db.auth.getSession();
  if (session) { window.location.replace("dashboard.html"); return; }

  const loginForm = byId("loginForm");
  const registerForm = byId("registerForm");
  if (loginForm) loginForm.addEventListener("submit", handleLogin);
  if (registerForm) registerForm.addEventListener("submit", handleRegister);
});

/* ---------- Login ---------- */
async function handleLogin(event) {
  event.preventDefault();          // stop the browser reloading the page
  clearMessage();

  const email = byId("email").value.trim();
  const password = byId("password").value;

  if (!isValidEmail(email)) return showMessage("Enter a valid email address.");
  if (!password)            return showMessage("Enter your password.");

  setLoading(true, "Logging in…", "Log in");
  const { error } = await db.auth.signInWithPassword({ email, password });
  setLoading(false, "", "Log in");

  if (error) return showMessage(friendlyError(error));
  window.location.replace("dashboard.html");
}

/* ---------- Register ---------- */
async function handleRegister(event) {
  event.preventDefault();
  clearMessage();

  const fullName     = byId("fullName").value.trim();
  const businessName = byId("businessName").value.trim();
  const businessType = byId("businessType").value;
  const phone        = byId("phone").value.trim();
  const email        = byId("email").value.trim();
  const password     = byId("password").value;

  if (fullName.length < 2)           return showMessage("Enter your full name.");
  if (businessName.length < 2 || businessName.length > 120) {
    return showMessage("Business name must be between 2 and 120 characters.");
  }
  if (phone && !isValidKenyanPhone(phone)) return showMessage("Enter a valid Kenyan phone number, like 0712 345 678.");
  if (!isValidEmail(email))          return showMessage("Enter a valid email address.");
  if (password.length < 8)           return showMessage("Your password must have at least 8 characters.");

  setLoading(true, "Creating your account…", "Create account");

  // The `data` below is stored as user metadata.
  // Our database trigger (handle_new_auth_user) reads it to create the profile and business.
  const { data, error } = await db.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName, business_name: businessName, business_type: businessType, phone },
      emailRedirectTo: window.location.origin + "/login.html"
    }
  });

  setLoading(false, "", "Create account");

  if (error) return showMessage(friendlyError(error));

  // With email confirmation ON, Supabase hides duplicates by returning a user with no identities.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return showMessage("An account with this email already exists. Try logging in.");
  }

  if (data.session) {
    window.location.replace("dashboard.html");        // confirmation OFF: logged in already
  } else {
    byId("registerForm").reset();
    showMessage("Account created. Check your email and click the confirmation link, then log in.", "success");
  }
}