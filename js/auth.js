"use strict";

function showAuthMessage(message, isError = false) {
  const element = document.querySelector("#form-message");
  element.textContent = message;
  element.hidden = false;
  element.classList.toggle("is-error", isError);
}

function setFormBusy(form, busy) {
  const button = form.querySelector('button[type="submit"]');
  button.disabled = busy;
  button.textContent = busy
    ? (form.dataset.authForm === "register" ? "Creating account…" : "Signing in…")
    : (form.dataset.authForm === "register" ? "Create account" : "Sign in");
}

async function handleLogin(form, client) {
  const formData = new FormData(form);
  const { error } = await client.auth.signInWithPassword({
    email: String(formData.get("email")).trim(),
    password: String(formData.get("password"))
  });

  if (error) {
    showAuthMessage(error.message, true);
    return;
  }
  window.location.replace("dashboard.html");
}

async function handleRegistration(form, client) {
  const formData = new FormData(form);
  const fullName = String(formData.get("full_name")).trim();
  const businessName = String(formData.get("business_name")).trim();
  const password = String(formData.get("password"));
  const confirmation = String(formData.get("confirm_password"));

  if (password.length < 8) {
    showAuthMessage("Use a password with at least 8 characters.", true);
    return;
  }
  if (password !== confirmation) {
    showAuthMessage("The passwords do not match.", true);
    return;
  }

  const redirectTo = new URL("dashboard.html", window.location.href).href;
  const { data, error } = await client.auth.signUp({
    email: String(formData.get("email")).trim(),
    password,
    options: {
      data: { full_name: fullName, business_name: businessName },
      emailRedirectTo: redirectTo
    }
  });

  if (error) {
    showAuthMessage(error.message, true);
    return;
  }

  if (data.session) {
    window.location.replace("dashboard.html");
    return;
  }
  showAuthMessage("Your account is ready. Check your email to confirm your address, then sign in.");
  form.reset();
}

async function initializeAuthPage() {
  const form = document.querySelector("#auth-form");
  const client = window.biasharaSupabase;
  if (!client) {
    showAuthMessage(window.BIASHARA_SUPABASE_ERROR || "Supabase is not configured.", true);
    form.querySelector('button[type="submit"]').disabled = true;
    return;
  }

  const { data, error } = await client.auth.getSession();
  if (error) {
    showAuthMessage(error.message, true);
    return;
  }
  if (data.session) {
    window.location.replace("dashboard.html");
    return;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    setFormBusy(form, true);
    try {
      if (form.dataset.authForm === "register") {
        await handleRegistration(form, client);
      } else {
        await handleLogin(form, client);
      }
    } catch (error) {
      showAuthMessage(error instanceof Error ? error.message : "The request could not be completed.", true);
    } finally {
      setFormBusy(form, false);
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initializeAuthPage().catch((error) => {
    showAuthMessage(error instanceof Error ? error.message : "Authentication could not be initialized.", true);
  });
});
