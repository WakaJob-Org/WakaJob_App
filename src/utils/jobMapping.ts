import jobService from '../services/jobService';

// Maps a raw backend job record (position_vacant / job_type, nested users.*) into
// the shape JobDetailsScreen and the job cards actually read.
export const mapRawJobToJob = (rawJob: any, jobId?: string | null) => ({
    id: rawJob?.id || jobId,
    title: rawJob?.title || rawJob?.position_vacant || undefined,
    company: rawJob?.users?.full_name || undefined,
    location: rawJob?.location || undefined,
    salary: rawJob?.salary || 'Competitive',
    type: rawJob?.job_type || 'Full-time',
    description: rawJob?.description,
    category: rawJob?.category,
    email: rawJob?.users?.email || '',
    phone: rawJob?.users?.profiles?.phone_number || '',
    postedAt: rawJob?.created_at,
    imageUrl: rawJob?.image_url || rawJob?.job_image,
    requirements: rawJob?.qualifications ? rawJob.qualifications.split(',') : [],
    employerId: rawJob?.employer_id,
    employer_id: rawJob?.employer_id,
});

// Loads a job by id and returns it ready for the 'JobDetails' screen, or null if
// it can't be loaded (for example the employer deleted it).
export const loadJobForDetails = async (jobId: string) => {
    try {
        const raw = await jobService.getJobById(jobId);
        if (!raw) return null;
        return mapRawJobToJob(raw, jobId);
    } catch {
        return null;
    }
};
