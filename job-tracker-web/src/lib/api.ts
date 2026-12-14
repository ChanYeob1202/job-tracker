/*  
  A fetch wrapper that automatically attaches the JWT token to request headers. 
*/

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ??
  process.env.API_URL ??
  "http://localhost:3001";

/*
  Ask the API for a fresh access token using the httponly refresh cookie.
  We don't read the cookie ourselves (we can't — it's httpOnly); `credentials:
  "include"` tells the browser to attach it automatically. Returns true if a
  new access token was issued and persisted.
*/

/* 
  why? -> 
*/

async function tryRefresh(): Promise<boolean> {
  try {
    const res = await fetch(API_BASE + "/auth/refresh", {
      method: "POST",
      credentials: "include",
    });

    if(!res.ok)return false;
    return true;

  } catch {
    return false;
  }
}

export const apiFetch = async (
  path: string,
  options?: RequestInit,
  _retry = false,
): Promise<Response | undefined> => {
  
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options?.headers as Record<string, string>),
  };

  try {
    const response = await fetch(API_BASE + path, {
      ...options,
      headers,
      credentials: "include"
    });
    
    if (response.status === 401 && !_retry) {
      // Access token likely expired → try a silent refresh, then retry once.
      const refreshed = await tryRefresh();
      if (refreshed) {
        return apiFetch(path, options, true);
      } else if (path !== "/auth/me") {
        // /auth/me only asks "am I signed in?" — a 401 there is a normal "no",
        // not an expired session. Redirecting on it reloads /signin, which calls
        // /auth/me again → 401 → reload → ... forever.
        window.location.href = "/signin";
      }
      return undefined;
    }

    if (!response.ok) {
      console.log(`Http error: ${response.status}`);
    }

    return response;
  } catch (error) {
    console.error(`An error occured during request ${error}`);
  }
};
