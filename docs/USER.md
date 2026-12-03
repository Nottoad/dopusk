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

For access with multiple levels, request another level on the active grant. Increases and downgrades requested by regular holders go through approval. dopusk records the new level once the target system confirms the change. If the grant expires before the change is applied, dopusk cancels the change. The request history shows the result.

At expiry, dopusk closes the grant in **My access**. In Observe mode, access can remain available in the target system. Ask the resource owner or an administrator if it needs to be removed.

### Sign in to a Kubernetes cluster

1. Get the cluster's kubeconfig and sign-in instructions from your administrator. Use the context for the cluster named on your grant and sign in with the same organization account you use in dopusk.
2. Run [`kubectl auth whoami`](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_auth/kubectl_auth_whoami/) in that context. Compare the username in the output with **Cluster username** on your active grant in **My access**.
3. If the usernames differ, check the selected context and the account you signed in with.

## Requesting access

Open **Catalog** (`/catalog`) to browse requestable access items across connected systems. Click an item's name to open its access card (properties, owners, and holders if visibility allows).

![Access card](screens/12-resource-card.png)

Requests take three steps, and your browser keeps the draft until you send it:

1. **Who and what (`/catalog`):** search or filter by system, click **Add** on one or more items, then click **Continue to request** in the selection bar. In the cart, choose **For me** or **For someone else** (if enabled in Settings). Access already granted to the recipient or covered by a pending request is marked in the catalog and excluded from submission.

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

If you own a system or specific access item, **Approvals** and **My resources** appear in your navigation. Open **Approvals** (`/approvals`) to approve or reject pending items (rejection requires a comment). For manual decisions, only eligible people other than the requester and recipient can approve. If automatic approval of owner requests is on, dopusk can record your first approval when you request standard access you own for someone else. Administrators approve requests to grant or increase privileged access.

![Approvals queue](screens/08-approvals.png)

Owners can initiate revocation or a downgrade directly, including for their own access. If the holder is another owner of the resource, an administrator or a third owner must approve the change, including for privileged access. Administrators can initiate these changes directly.
