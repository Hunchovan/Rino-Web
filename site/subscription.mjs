export const firebaseProjectId = "bookzone-544d0";
export const dateOf = value => value?.toDate?.() ?? (value ? new Date(value) : null);

export const activeSubscription = (profile, kind) =>
  profile[`has${kind[0].toUpperCase()}${kind.slice(1)}Subscription`] === true &&
  String(profile[`${kind}SubscriptionStatus`]).toLowerCase() === "active" &&
  dateOf(profile[`${kind}SubscriptionEnd`]) > new Date();

export const hasMediaSubscription = profile =>
  activeSubscription(profile, "resumo") || activeSubscription(profile, "fullAccess");
