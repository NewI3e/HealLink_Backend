export interface Doctor {
  id: number;
  name: string;
  specialization: string;
  departmentId: number;
  email: string;
}

export const doctors: Doctor[] = [
  {
    id: 1,
    name: 'Dr. Sarah Ahmed',
    specialization: 'Interventional Cardiologist',
    departmentId: 1,
    email: 'sarah.ahmed@hospital.com',
  },
  {
    id: 2,
    name: 'Dr. Michael Rahman',
    specialization: 'Neurologist',
    departmentId: 2,
    email: 'michael.rahman@hospital.com',
  },
  {
    id: 3,
    name: 'Dr. Fatima Khan',
    specialization: 'Orthopedic Surgeon',
    departmentId: 3,
    email: 'fatima.khan@hospital.com',
  },
  {
    id: 4,
    name: 'Dr. James Wilson',
    specialization: 'Pediatrician',
    departmentId: 4,
    email: 'james.wilson@hospital.com',
  },
  {
    id: 5,
    name: 'Dr. Ayesha Siddiqua',
    specialization: 'Dermatologist',
    departmentId: 5,
    email: 'ayesha.siddiqua@hospital.com',
  },
  {
    id: 6,
    name: 'Dr. David Lee',
    specialization: 'Oncologist',
    departmentId: 7,
    email: 'david.lee@hospital.com',
  },
];
