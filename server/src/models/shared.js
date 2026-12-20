// Field definitions shared by more than one schema.
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const emailField = {
  type: String,
  required: [true, 'Email is required'],
  trim: true,
  lowercase: true,
  maxlength: 254,
  match: [EMAIL_PATTERN, 'Email is not valid']
};
