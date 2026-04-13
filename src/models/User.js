import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: [2, "Name must be at least 2 characters"],
      maxlength: [60, "Name cannot exceed 60 characters"],
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, "Please provide a valid email"],
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [8, "Password must be at least 8 characters"],
      select: false, // never returned in queries by default
    },
    avatar: {
      type: String,
      default: null,
    },
    // Workspace role: used to guard assign/delegate endpoints
    role: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
    },
    // Soft-delete / account status
    is_active: {
      type: Boolean,
      default: true,
    },
    // Refresh-token family (one per device; array for multi-device)
    refresh_tokens: {
      type: [String],
      select: false,
      default: [],
    },
    // For email-based reminder notifications
    email_notifications: {
      type: Boolean,
      default: true,
    },
    // Timezone string (e.g. "Asia/Kolkata") — used by reminder cron
    timezone: {
      type: String,
      default: "UTC",
    },
    last_login_at: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// ─── Indexes ─────────────────────────────────────────────────────────────────
// email index is already created by `unique: true` on the field definition
userSchema.index({ name: "text" }); // for user-search in assignment flow

// ─── Pre-save hook: hash password ────────────────────────────────────────────
userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

// ─── Instance methods ─────────────────────────────────────────────────────────
userSchema.methods.comparePassword = async function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.methods.addRefreshToken = function (token) {
  // Keep a maximum of 5 active sessions per user
  if (this.refresh_tokens.length >= 5) {
    this.refresh_tokens.shift();
  }
  this.refresh_tokens.push(token);
};

userSchema.methods.removeRefreshToken = function (token) {
  this.refresh_tokens = this.refresh_tokens.filter((t) => t !== token);
};

userSchema.methods.toPublicJSON = function () {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    avatar: this.avatar,
    role: this.role,
    email_notifications: this.email_notifications,
    timezone: this.timezone,
    created_at: this.created_at,
  };
};

const User = mongoose.model("User", userSchema);
export default User;
