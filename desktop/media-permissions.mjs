function originOf(value) {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/** Allow microphone capture only for Solen's configured application origin. */
export function createMediaPermissionPolicy(appUrl) {
  const allowedOrigin = originOf(appUrl);

  function matchesOrigin(value) {
    return allowedOrigin !== null && originOf(value) === allowedOrigin;
  }

  return {
    check(permission, requestingOrigin, details = {}) {
      if (permission !== "media") return false;
      if (!matchesOrigin(details.securityOrigin || requestingOrigin)) return false;
      return details.mediaType === "audio";
    },

    request(permission, details = {}) {
      if (permission !== "media") return false;
      if (!matchesOrigin(details.securityOrigin)) return false;
      const mediaTypes = Array.isArray(details.mediaTypes) ? details.mediaTypes : [];
      return mediaTypes.length > 0 && mediaTypes.every((type) => type === "audio");
    },
  };
}
