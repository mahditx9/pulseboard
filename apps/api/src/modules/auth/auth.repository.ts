import { db } from "../../prisma/db.js";

export type PublicUser = {
  id: string;
  email: string;
  name: string;
};

export type StoredUser = PublicUser & {
  passwordHash: string;
};

export interface UserRepository {
  findByEmail(email: string): Promise<StoredUser | null>;
  findPublicById(id: string): Promise<PublicUser | null>;
  create(input: {
    email: string;
    name: string;
    passwordHash: string;
  }): Promise<PublicUser>;
}

export const userRepository: UserRepository = {
  findByEmail(email) {
    return db.orm.public.User
      .select("id", "email", "name", "passwordHash")
      .whereUnique({ email })
      .first();
  },

  findPublicById(id) {
    return db.orm.public.User
      .select("id", "email", "name")
      .whereUnique({ id })
      .first();
  },

  create(input) {
    // Project the output so passwordHash never leaves the repository.
    return db.orm.public.User
      .select("id", "email", "name")
      .create(input);
  },
};
