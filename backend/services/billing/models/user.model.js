import mongoose from "mongoose";

// The billing service updates only the shared users collection's coin balance.
const userSchema = new mongoose.Schema(
  { interviewCoin: { type: Number, default: 150 } },
  { strict: false, versionKey: false }
);

export default mongoose.models.User || mongoose.model("User", userSchema);
