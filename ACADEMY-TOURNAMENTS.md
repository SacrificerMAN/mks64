# Publishing academy tournament updates

The public page is /academy-tournaments.html. The academy's announcements are separate from the existing external events directory at /tournaments.html.

Add confirmed events to the `events` array in `academy-tournament-events.json` and deploy the site. Required: `title` and `startsAt` (ISO 8601 with an explicit offset, e.g. India time uses `+05:30`). Optional: `endsAt`, `format`, `timeControl`, `platform`, `venue`, `details`, HTTPS `registrationUrl`, `eventUrl`, and `resultsUrl`. Set `status` to `completed` or `cancelled` when applicable. An ended event automatically moves to Past & Results; set `endsAt` to keep live events in Upcoming until the end. Add an official results URL once available. Do not publish private attendee/contact data or unconfirmed events.
