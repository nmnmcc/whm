/** The public parts of two SSH keys that nobody has the other parts of. */
import { SshKey } from "#domain/SshKey";

export const edKey = SshKey.make(
  "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOGSoZ9yfH3ocwFo+pdEe1YkNDDSP9xn9oGQeLhmWQhH jo@example.com",
);
export const rsaKey = SshKey.make(
  "ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQCq55zh4S1W7b4OSkJs/7A1/y9AZ20AJyW5Xr0sES0IkXSk1V2ok9rNFf3tQFA0X8p89PmPyMNW9+UgCN1cN+W93L0NAW6OqH4XQcF9+siHo6+xUy1y1CQLdMpFgj1ThbsJRKNjOOkTWbLHbEevnLdpGRoDLGoi1lD3Q2x/oQQ1aEBDx+/EER43f4MZVzH46LNsg/PTOSWfFMp9n8xrFfQ3SktzInuy/S/Qjlfc01I688NWFbjUwMPZDddlwEt9l7MAZKQ1QPXuAIcQuE6Ho73yt+z5DpVt1nttsGrJmPE5BF0SlddpGoyZlc+lFV9pjHXEuEQt6jNTEcq0o1tjAcfj jo@example.com",
);
