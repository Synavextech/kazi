import { create } from 'zustand';
import { api } from '../lib/api';
import { useAuthStore } from './useAuthStore';

export const useDashboardStore = create((set, get) => ({
  wsConnected: false,
  categories: [],
  activeJobs: [],
  matchedJobs: [],
  recentHirings: [],
  myInterviews: [],
  myApplications: [],
  selectedJob: null,
  filters: {
    search: '',
    category_id: '',
    country: ''
  },
  loading: false,
  error: null,

  setWsConnected: (wsConnected) => set({ wsConnected }),
  setSelectedJob: (selectedJob) => set({ selectedJob }),
  setFilters: (patch) => set((state) => ({ filters: { ...state.filters, ...patch } })),

  loadCategories: async () => {
    try {
      const data = await api.get('/api/jobs/categories');
      set({ categories: data.categories || [] });
    } catch {
      // Keep empty state cleanly
    }
  },

  loadDashboardData: async () => {
    set({ loading: true, error: null });
    try {
      const [jobsRes, matchedRes, hiringsRes, interviewsRes, catsRes] = await Promise.all([
        api.get('/api/jobs'),
        api.get('/api/jobs/matched'),
        api.get('/api/jobs/recent-hirings'),
        api.get('/api/interviews/mine'),
        api.get('/api/jobs/categories')
      ]);

      set({
        activeJobs: jobsRes.jobs || [],
        matchedJobs: matchedRes.jobs || [],
        recentHirings: hiringsRes.hirings || [],
        myInterviews: interviewsRes.interviews || [],
        categories: catsRes.categories || [],
        loading: false
      });
    } catch (err) {
      set({ loading: false, error: err.message });
    }
  },

  refreshJobsAndMatched: async () => {
    try {
      const auth = useAuthStore.getState();
      const isApplicant = auth.authenticated && auth.user?.role === 'applicant';
      if (isApplicant) {
        const [jobsRes, matchedRes] = await Promise.all([
          api.get('/api/jobs'),
          api.get('/api/jobs/matched')
        ]);
        set({
          activeJobs: jobsRes.jobs || [],
          matchedJobs: matchedRes.jobs || []
        });
      } else {
        const jobsRes = await api.get('/api/jobs');
        set({ activeJobs: jobsRes.jobs || [] });
      }
    } catch {}
  },

  // Real-Time WebSocket Event Handlers
  handleJobCreated: (payload) => {
    const job = payload?.job;
    if (!job) return;
    set((state) => ({
      activeJobs: [job, ...state.activeJobs.filter((j) => j.id !== job.id)]
    }));
    get().refreshJobsAndMatched();
  },

  handleJobUpdated: (payload) => {
    const job = payload?.job;
    if (!job) return;
    set((state) => {
      if (job.status !== 'active') {
        return {
          activeJobs: state.activeJobs.filter((j) => j.id !== job.id),
          matchedJobs: state.matchedJobs.filter((j) => j.id !== job.id)
        };
      }
      const exists = state.activeJobs.some((j) => j.id === job.id);
      return {
        activeJobs: exists
          ? state.activeJobs.map((j) => (j.id === job.id ? { ...j, ...job } : j))
          : [job, ...state.activeJobs]
      };
    });
    get().refreshJobsAndMatched();
  },

  handleJobDeleted: (payload) => {
    const jobId = payload?.jobId;
    if (!jobId) return;
    set((state) => ({
      activeJobs: state.activeJobs.filter((j) => j.id !== jobId),
      matchedJobs: state.matchedJobs.filter((j) => j.id !== jobId)
    }));
  },

  handleNewHiring: (payload) => {
    const hiring = payload?.hiring;
    if (!hiring) return;
    set((state) => ({
      recentHirings: [hiring, ...state.recentHirings.filter((h) => h.id !== hiring.id)].slice(0, 20)
    }));
  },

  refreshMyInterviews: async () => {
    try {
      const res = await api.get('/api/interviews/mine');
      set({ myInterviews: res.interviews || [] });
    } catch {}
  }
}));
