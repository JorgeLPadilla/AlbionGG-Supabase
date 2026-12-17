import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';
import { joinGuild } from '@/lib/guilds';
import { errorText } from '@/lib/supabase';

// Enlace de invitación: /unirse/CODIGO. Une al usuario y lo lleva al gremio.
export default function JoinGuildPage() {
  const { code } = useParams();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // evita unirse dos veces en modo estricto
    started.current = true;
    joinGuild(code)
      .then((id) => {
        toast.success('Te uniste al gremio');
        navigate(`/gremios/${id}`, { replace: true });
      })
      .catch((e) => setError(errorText(e)));
  }, [code, navigate]);

  return (
    <div className="p-4 sm:p-8 max-w-md mx-auto">
      <Card>
        <CardContent className="p-6 text-sm text-center space-y-3">
          {error ? (
            <>
              <p className="text-destructive">{error}</p>
              <Link to="/gremios" className="text-primary hover:underline">Ir a Mis Gremios</Link>
            </>
          ) : (
            <p className="flex items-center justify-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Uniéndote al gremio…
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
