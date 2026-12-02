import type { z } from "zod";

type ConnectorCapability = "ensureAccount" | "disableAccount" | "ensureEntitlement";

// Canonical identifier of an external object; `entitlement.external_ref` of every connector has it.
export interface ExternalRef {
  readonly object: string;
}

export interface ObjectDiff {
  readonly expectedRoles: readonly string[];
  readonly missing: readonly string[];
  readonly extra: readonly string[];
}

export interface ConnectorSchema<TRef extends ExternalRef = ExternalRef> {
  readonly type: string;
  readonly capabilities: readonly ConnectorCapability[];
  readonly externalRef: z.ZodType<TRef>;
  // Role keys are snapshot external IDs. Missing group attributes are passed as undefined.
  diffObject?(ref: TRef, attrs: ExternalObject["attrs"] | undefined): ObjectDiff;
  readonly accountDirectory?: "external" | "derived";
  readonly credentialLabel?: string;
  readonly credentialName?: string;
  readonly supportsCredentialExpiryLookup?: boolean;
  readonly supportsGroupImport?: boolean;
  readonly groupImportRequiresAccessLevel?: boolean;
  readonly membershipProtectedAccounts?: readonly string[];
  readonly connectionSchema?: z.ZodType;
  readonly secretKeys?: readonly string[];
}

export interface ConnectorAccount {
  readonly externalId: string;
  readonly login?: string;
}

export interface ConnectorPerson {
  readonly login: string;
  readonly email?: string;
  readonly fullName: string;
  readonly externUid?: string;
}

export interface ConnectionCheck {
  readonly reachable: boolean;
  readonly version?: string;
  readonly missingPermissions: readonly string[];
  readonly warnings: readonly string[];
  readonly credentialExpiresAt?: Date;
}

type ExternalObjectKind = "group" | "role" | "account";

export interface ExternalObject {
  readonly kind: ExternalObjectKind;
  // For a group this is the value `external_ref.object` takes; `listMembers` accepts it.
  readonly externalId: string;
  readonly name: string;
  readonly attrs: Readonly<Record<string, unknown>>;
}

export interface ExternalMember {
  readonly account: ConnectorAccount;
  readonly attrs: Readonly<Record<string, unknown>>;
}

export interface GrantOptions {
  readonly expiresAt?: Date;
}

export type MutationResult =
  | { readonly result: "changed"; readonly details?: Readonly<Record<string, unknown>> }
  | { readonly result: "already" };

export interface AccountResult {
  readonly result: "changed" | "already";
  readonly account: ConnectorAccount;
  // `already` only: the account still awaits the password setup its invitation asks for.
  readonly passwordSetupPending?: boolean;
}

export interface Connector<TRef extends ExternalRef = ExternalRef> {
  describe(): ConnectorSchema<TRef>;
  check(): Promise<ConnectionCheck>;
  listObjects(): Promise<readonly ExternalObject[]>;
  listMembers(object: string): Promise<readonly ExternalMember[]>;
  grant(account: ConnectorAccount, ref: TRef, options?: GrantOptions): Promise<MutationResult>;
  revoke(account: ConnectorAccount, ref: TRef): Promise<MutationResult>;
  ensureAccount?(person: ConnectorPerson): Promise<AccountResult>;
  disableAccount?(account: ConnectorAccount): Promise<MutationResult>;
  ensureEntitlement?(ref: TRef): Promise<MutationResult>;
}
