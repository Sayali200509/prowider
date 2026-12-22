export interface ProviderShell {
  id: number;
  name: string;
  isActive: boolean;
  services: string[];
}

export interface ProvidersResponse {
  providers: ProviderShell[];
  pendingAllocations: number;
}

export interface ProviderStats {
  id: number;
  name: string;
  email: string;
  isActive: boolean;
  services: string[];
  monthKey: string;
  quotaLimit: number;
  used: number;
  remainingQuota: number;
  totalLeadsReceived: number;
}

export interface DashboardLead {
  assignmentId: number;
  leadId: number;
  customerName: string;
  mobile: string;
  city: string;
  serviceId: number;
  serviceName: string;
  description: string | null;
  receivedAt: string;
  assignedAt: string;
}

export interface ProviderLeadsResponse {
  provider: ProviderStats;
  leads: {
    items: DashboardLead[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
}

export interface AssignmentEvent {
  assignmentId: number;
  leadId: number;
  providerId: number;
  providerName: string;
  customerName: string;
  mobile: string;
  city: string;
  serviceId: number;
  serviceName: string;
  assignedAt: string;
}
