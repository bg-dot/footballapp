# Analytics Event Catalog

This catalog is the contract for `lib/analytics-events.ts`. Test-account events are excluded from decision reports. Client events record intent or a UI transition; completed business outcomes must be verified from canonical database rows.

| Event | Meaning | Authority |
|---|---|---|
| landing_viewed | Localized landing became visible | client intent |
| signup_started | Signup interaction began | client intent |
| signup_completed | Auth/profile signup completed | DB-derived outcome |
| favorite_team_selected | Favourite team persisted | DB-derived outcome |
| first_follow_completed | First valid follow persisted | DB-derived outcome |
| activation_completed | Derived activation evidence became complete | server/DB-derived |
| feed_viewed | Following or Discover became visible | client intent |
| first_log | First match log persisted | DB-derived outcome |
| log_match | Match log persisted | DB-derived outcome |
| rate_match | Rating persisted | DB-derived outcome |
| comment_added | Match comment persisted | DB-derived outcome |
| post_created | General or match-linked post persisted | DB-derived outcome |
| post_replied | Reply persisted | DB-derived outcome |
| composer_opened | Composer became available | client intent |
| match_tagged | Composer attached a match/reference | client intent plus post outcome |
| post_detail_opened | Thread/detail became visible | client intent |
| follow_user | Follow state changed | DB-derived outcome |
| notification_opened | A notification target was opened | client intent |
| reply_received | A persisted reply notification was created | DB-derived outcome |
| daily_game_viewed | Daily game became visible | client intent |
| daily_played | Daily game submission persisted | DB-derived outcome |
| prediction_made | Prediction persisted | DB-derived outcome |
| share_clicked | Native/copy share action invoked | client intent |

## Property rules

Properties are allow-listed, low-cardinality and free of message text, email, names, ciphertext or secrets. IDs may be used only where necessary for server-side debugging and must obey raw-event retention. Every new event requires this file, the typed registry, a call-site test and an owner for the resulting decision.
