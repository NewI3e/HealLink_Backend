import { doctors, type Doctor } from './doctor.modeles.js';

const getAllDoctors = (): Doctor[] => {
  return doctors;
};

export const DoctorService = {
  getAllDoctors,
};
