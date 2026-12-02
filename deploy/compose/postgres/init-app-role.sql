DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dopusk_app') THEN
    CREATE ROLE dopusk_app LOGIN PASSWORD 'dopusk-stand-app-password';
  END IF;
END
$$;
