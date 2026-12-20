import bcrypt from 'bcryptjs';
import {
  Schema,
  model,
  type HydratedDocument,
  type InferSchemaType,
} from 'mongoose';

export const USER_ROLES = ['USER', 'OPERATOR', 'ADMIN'] as const;
export const USER_STATUSES = ['ACTIVE', 'SUSPENDED'] as const;

export type UserRole = (typeof USER_ROLES)[number];
export type UserStatus = (typeof USER_STATUSES)[number];

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const BCRYPT_SALT_ROUNDS = 12;

const userSchema = new Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [80, 'Name cannot exceed 80 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [EMAIL_REGEX, 'Please provide a valid email address'],
    },
    // Set by Better Auth for Google sign-ins (and email verification later).
    emailVerified: {
      type: Boolean,
      default: false,
    },
    // Null for Google-only accounts; hashed with bcrypt before saving.
    password: {
      type: String,
      default: null,
      select: false,
    },
    role: {
      type: String,
      enum: USER_ROLES,
      default: 'USER',
    },
    phone: {
      type: String,
      default: '',
      trim: true,
      maxlength: [20, 'Phone cannot exceed 20 characters'],
    },
    // ImgBB hosted URL.
    image: {
      type: String,
      default: '',
      trim: true,
    },
    bio: {
      type: String,
      default: '',
      trim: true,
      maxlength: [500, 'Bio cannot exceed 500 characters'],
    },
    status: {
      type: String,
      enum: USER_STATUSES,
      default: 'ACTIVE',
    },
    // Wishlist of saved specialists.
    savedDoctors: {
      type: [
        {
          type: Schema.Types.ObjectId,
          ref: 'Doctor',
        },
      ],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.password;
        return ret;
      },
    },
    toObject: {
      transform: (_doc, ret) => {
        delete ret.password;
        return ret;
      },
    },
  },
);

// Hash only when the password actually changes; keep null for Google logins.
userSchema.pre('save', async function () {
  if (!this.isModified('password') || !this.password) {
    return;
  }

  this.password = await bcrypt.hash(this.password, BCRYPT_SALT_ROUNDS);
});

export type User = InferSchemaType<typeof userSchema>;
export type UserDocument = HydratedDocument<User>;

export const UserModel = model('User', userSchema);
