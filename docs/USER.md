# Using dopusk

Short guide for employees and resource owners. For administration and catalog setup, see [ADMIN.md](ADMIN.md).

## Sign in and profile

Sign in through your organization's identity provider (**Sign in with SSO**): dopusk stores no passwords of its own. On first sign-in your UI language comes from your browser (`Accept-Language`) or the installation default; use the controls at the bottom of the sidebar to switch between `RU` and `EN` and choose the light, dark, or system theme. Your choices are saved in your profile.

![Sign-in screen](screens/01-login.png)

Open the account menu in the header and choose **My sessions** to see your devices, IP addresses, sign-in times, and expiry times. You can end an individual session or end all other sessions after confirmation; your current session remains active.

## My access

**My access** (`/access`) lists every active access item you hold, when it was granted, and when it expires.

- **With an expiry date:** dopusk sends reminders before expiry (by default 14, 7, and 1 days prior). Click **Extend** (or open the **Now** block when an item expires soon) to choose a new duration up to the allowed maximum and send an extension request. Once submitted, the grant shows **Extension pending**.
- **No expiry:** requires no extension.
- **Give up access:** open the `⋯` menu on an active item to return access early. Access is revoked immediately in the target system and moves to the **History** tab.
- **History:** shows revoked, expired, and given-up access with the revocation reason. Revoked access can only be restored with a new request.

![My access](screens/02-my-access.png)

For access with multiple levels, request another level on the active grant. Increases and downgrades requested by regular holders go through approval. The current level stays in place until the target system confirms the change. The request history shows the result.

### Connecting over SSH

1. Request SSH access in **Catalog** for the host group and local account you need.
2. After approval, open the active SSH grant in **My access** and request an SSH certificate. Paste your OpenSSH public key, for example the contents of `~/.ssh/id_ed25519.pub`. Keep the matching private key on your computer.
3. Save the issued certificate as `~/.ssh/dopusk-cert.pub`. Inspect its validity and principals, then connect using the account and host provided by your administrator.

   ```sh
   ssh-keygen -L -f ~/.ssh/dopusk-cert.pub
   ssh -i ~/.ssh/id_ed25519 -o CertificateFile=~/.ssh/dopusk-cert.pub deploy@web.example.com
   ```

Request a fresh certificate when the current one expires. Its lifetime is limited by the system's certificate lifetime and the earliest expiry of the grants it uses. Giving up access stops new issuance immediately. A certificate already issued can still start a session until its displayed expiry.

## Requesting access

Open **Catalog** (`/catalog`) to browse requestable access items across connected systems. Click an item's name to open its access card (properties, owners, and holders if visibility allows).

![Access card](screens/12-resource-card.png)

Requests take three steps, and your browser keeps the draft until you send it:

1. **Who and what (`/catalog`):** choose **For me** or **For someone else** (if enabled in Settings), search or filter by system, and click **Request** on one or more items. Items you already have or that have a pending request are marked in the catalog and excluded from submission.

![Catalog and request cart](screens/03-catalog.png)

2. **Duration and justification (`/requests/new`):** set the duration (preset pills or **Until date**, up to the item's maximum; perpetual access has no duration input) and enter a justification if required.

![Request step 2: duration and justification](screens/04-request-new.png)

3. **Review (`/requests/new/review`):** verify the recipient, items, approvers, and justification, then click **Send request**.

![Request step 3: review](screens/05-request-review.png)

## Tracking and cancelling requests

Open **Requests** (`/requests`) to check status across **Sent by me**, **For me**, and **All** (visibility of other people's requests depends on Settings).

![Requests list](screens/06-requests.png)

Open a request (`/requests/:id`) to see item-by-item progress: submitted -> awaiting approval (step 1 or 2) -> approved or rejected (with comment) -> granting -> granted.

- While no decision has been made on the request, the requester can click **Cancel request** (or **Cancel item** on a single undecided item).
- If someone else requested access for you, only the requester can cancel the pending request; once granted, you can return it via **Give up access** in **My access**.
- On a rejected item, click **Request again** to reopen the cart with that item.

![Request detail and progress](screens/07-request-detail.png)

## People

Open **People** (`/people`) to search employees and guests by name or login (offboarded people are hidden by default).

![People directory](screens/09-people.png)

Open a person's page (`/people/:id`) to view their details, the resources they own, and—depending on visibility settings—their active access and request history. You always see your own full page. When requesting for others is allowed, click **Request access** from a person's page to open the catalog with that recipient pre-selected.

![Person page](screens/10-person-detail.png)

## For resource owners

If you own a system or specific access item, **Approvals** and **My resources** appear in your navigation. Open **Approvals** (`/approvals`) to approve or reject pending items (rejection requires a comment). You can never approve your own request or a request where you are the recipient; privileged access is approved by administrators only.

![Approvals queue](screens/08-approvals.png)

Owners can revoke or lower a holder's access immediately. If the holder is a co-owner of the resource, an administrator or a third owner must approve the change. Administrators can act directly. Owners can also revoke or lower their own access immediately.
