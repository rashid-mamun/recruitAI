import { connectionProblem, mongoUri } from '@/config/db';

describe('MongoDB connection string', () => {
    it('drops the options the driver no longer accepts and keeps the rest', () => {
        expect(
            mongoUri(
                'mongodb+srv://a:b@c.example.net/app?useNewUrlParser=true&retryWrites=true&useUnifiedTopology=true&w=majority'
            )
        ).toBe('mongodb+srv://a:b@c.example.net/app?retryWrites=true&w=majority');
        expect(mongoUri('mongodb://localhost/app?useNewUrlParser=true')).toBe(
            'mongodb://localhost/app'
        );
    });

    it('leaves other connection strings alone', () => {
        const uri = 'mongodb://a:b@localhost:27017/app?authSource=admin';
        expect(mongoUri(uri)).toBe(uri);
        expect(mongoUri('mongodb://localhost/app')).toBe('mongodb://localhost/app');
    });

    it('says why a connection failed without the password', () => {
        const text = connectionProblem(new Error('cannot use mongodb://user:secret@host/app'));
        expect(text).toBe('Error: cannot use mongodb://***@host/app');
    });
});
