export const systemDetail = {
  "systemDetail.lead": "System owners, connection, mode ceiling and access.",
  "systemDetail.metaCeiling": "Mode ceiling: {mode} · changed in installation configuration",
  "systemDetail.owners.title": "System owners",
  "systemDetail.owners.subtitle": "approve requests for all {system} access",
  "systemDetail.owners.removeAria": "Remove owner: {person}",
  "systemDetail.owners.addLabel": "Add owner",
  "systemDetail.owners.searchPlaceholder": "Name or login",
  "systemDetail.owners.searchHint":
    "At least 2 characters: name or login. ↑ ↓ to move, Enter to select.",
  "systemDetail.owners.alreadyOwner": "Already an owner",
  "systemDetail.owners.noSearchResults": "No one found",
  "systemDetail.owners.footerNote":
    "Inherited by all access in the system. Changes save immediately and are recorded in the audit log.",
  "systemDetail.owners.emptyTitle": "No owners",
  "systemDetail.owners.emptyBody":
    "Admins approve requests for {system} access without custom owners.",
  "systemDetail.owners.toastAdded": "{person} is now an owner of {system}",
  "systemDetail.owners.toastRemoved": "{person} is no longer an owner of {system}",
  "systemDetail.owners.undo": "Undo",
  "systemDetail.owners.saveError": "Could not update owners. Changes were reverted.",
  "systemDetail.owners.lastDialogTitle": "Remove the last owner of {system}?",
  "systemDetail.owners.lastDialogBody":
    "{count} access items will have no owner: requests for them go to admins.",
  "systemDetail.owners.lastDialogBodyZero":
    "There will be no system owners left: requests without custom owners go to admins.",
  "systemDetail.owners.lastDialogConfirm": "Remove {person}",
  "systemDetail.access.title": "System access",
  "systemDetail.access.subtitle": "total: {count}",
  "systemDetail.access.emptyTitle": "No access in the catalog yet",
  "systemDetail.access.emptyBody": "Create a resource or import groups in Catalog management.",
  "systemDetail.access.inheritedNote": "inherited from system",
  "systemDetail.connection.title": "Connection",
  "systemDetail.connection.type": "Type",
  "systemDetail.connection.address": "Parameters",
  "systemDetail.connection.ceiling": "Mode ceiling",
  "systemDetail.connection.snapshot": "Snapshot",
  "systemDetail.connection.check": "Connection check",
  "systemDetail.connection.footerNote":
    "Address, keys and mode ceiling are set in the installation configuration (read-only).",
} as const;
