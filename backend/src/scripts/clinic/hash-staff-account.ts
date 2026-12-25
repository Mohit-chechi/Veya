import { randomBytes, scryptSync } from 'node:crypto';
import readline from 'node:readline';
import { z } from 'zod';
import { Role } from '../../services/clinic/types';

const roles: Role[] = ['reception', 'clinical', 'billing', 'records', 'manager'];

function parseArg(name: string): string {
    const idx = process.argv.indexOf(`--${name}`);
    if (idx === -1) return '';
    return process.argv[idx + 1]?.trim() || '';
}

async function readPasswordFromStdin(): Promise<string> {
    if (process.env.STAFF_PASSWORD) return process.env.STAFF_PASSWORD;
    if (!process.stdin.isTTY) {
        const chunks: Buffer[] = [];
        for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
        return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
    }
    return new Promise((resolve, reject) => {
        const rl = readline.createInterface({ input: process.stdin, output: process.stderr, terminal: true });
        process.stderr.write('Enter password (input hidden not supported in basic TTY; prefer STAFF_PASSWORD env or stdin pipe): ');
        rl.question('', answer => {
            rl.close();
            if (!answer) reject(new Error('Password cannot be empty.'));
            else resolve(answer);
        });
    });
}

/**
 * Generates one scryptSync staff entry ready for `CURAAI_STAFF_ACCOUNTS`.
 * Matches `ClinicAuth.signIn` in `backend/src/services/clinic/auth.ts` exactly.
 *
 * Example:
 *   $env:STAFF_PASSWORD="..."; npm --prefix backend run staff:hash -- --email desk@clinic.in --role reception
 *   $env:STAFF_PASSWORD="..."; npm --prefix backend run staff:hash -- --email dr.meera@clinic.in --role clinical --doctorId dr-meera
 */
export function buildStaffAccountEntry(email: string, role: Role, password: string, doctorId?: string) {
    const parsedEmail = z.string().email().max(100).parse(email.trim().toLowerCase());
    if (!roles.includes(role)) {
        throw new Error(`Invalid role "${role}". Expected one of: ${roles.join(', ')}`);
    }
    if (password.length < 12) {
        throw new Error('Production staff passwords must be at least 12 characters.');
    }
    if (role === 'clinical' && !doctorId?.trim()) {
        throw new Error('Role "clinical" requires --doctorId <id> matching a clinic doctor ID.');
    }
    const salt = randomBytes(16).toString('hex');
    const passwordHash = scryptSync(password, salt, 64).toString('hex');
    return {
        email: parsedEmail,
        salt,
        passwordHash,
        role,
        ...(role === 'clinical' ? { doctorId: doctorId!.trim() } : {}),
    };
}

async function main() {
    const email = parseArg('email');
    const role = parseArg('role') as Role;
    const doctorId = parseArg('doctorId');
    if (!email || !role) {
        console.error('Usage: npm run staff:hash -- --email <email> --role <reception|clinical|billing|records|manager> [--doctorId <id>]');
        process.exitCode = 1;
        return;
    }
    const password = await readPasswordFromStdin();
    const entry = buildStaffAccountEntry(email, role, password, doctorId || undefined);
    console.log(JSON.stringify(entry));
}

if (process.argv[1]?.includes('hash-staff-account')) {
    main().catch(err => {
        console.error(err instanceof Error ? err.message : err);
        process.exitCode = 1;
    });
}
